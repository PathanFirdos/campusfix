// Handler endpoints: what a handler (or admin) sees.
//
// Privacy rules used here:
//  1. We read from the VIEW complaints_visible, never from the complaints table.
//     The view hides complaints whose about_org_id equals app.org_id (the accused gets "not found").
//  2. We set app.org_id on every request, inside a transaction, with set_config(..., true).
//     "true" means the value lasts only until COMMIT, so it cannot leak into the next request
//     that reuses the same pooled connection.
//  3. No query here touches complaint_identity, so the reporter can never be returned.
const express = require("express");
const { pool } = require("../db");
const { requireAuth, requireRole } = require("../auth");

const router = express.Router();

const STATUSES = [
  "open", "in_progress", "resolved", "closed", "reopened", "escalation_pending_approval",
];

// GET /handler/complaints?status=open
router.get(
  "/complaints",
  requireAuth,
  requireRole("handler", "admin", "super_admin"),
  async (req, res) => {
    if (!req.user.orgId) {
      return res.status(403).json({ error: "You do not have permission" });
    }
    const status = req.query.status;
    if (status !== undefined && !STATUSES.includes(status)) {
      return res.status(400).json({ error: "unknown status" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId)]);
      const result = await client.query(
        `SELECT v.id, v.category_code, v.text, v.language, v.department, v.location,
                v.priority, v.status, v.escalation_level, v.is_anonymous,
                v.created_at, v.due_at, g.affected_count
         FROM complaints_visible v
         LEFT JOIN duplicate_groups g ON g.id = v.duplicate_group_id
         WHERE v.handler_org_id = $1
           AND ($2::text IS NULL OR v.status = $2)
         ORDER BY CASE v.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                  v.due_at NULLS LAST
         LIMIT 50`,
        [req.user.orgId, status || null]
      );
      await client.query("COMMIT");
      res.json({ complaints: result.rows });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("handler list failed:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    } finally {
      client.release();
    }
  }
);

module.exports = router;

// PATCH /handler/complaints/:id/status   body: { "status": "in_progress" | "resolved", "note"?: "..." }
//
// Who may do this: only the handler the complaint is assigned to.
// The accused is never the handler (the database check handler_not_accused), so they cannot change it either.
// Allowed moves (the handler cannot close; only the reporter's confirmation closes it, built later):
//   open or reopened -> in_progress
//   in_progress      -> resolved
const express = require("express");
const { pool } = require("../db");
const { requireAuth, requireRole } = require("../auth");

const router = express.Router();

const ALLOWED_FROM = {
  in_progress: ["open", "reopened"],
  resolved: ["in_progress"],
};

router.patch(
  "/complaints/:id/status",
  requireAuth,
  requireRole("handler", "admin", "super_admin"),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: "invalid complaint id" });
    }
    const { status, note } = req.body || {};
    if (!Object.keys(ALLOWED_FROM).includes(status)) {
      return res.status(400).json({ error: "status must be in_progress or resolved" });
    }
    const cleanNote =
      typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
    if (!req.user.orgId) {
      return res.status(403).json({ error: "You do not have permission" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId)]);

      // One UPDATE does the permission check and the state check together.
      const updated = await client.query(
        `UPDATE complaints
         SET status = $1,
             resolved_at = CASE WHEN $1 = 'resolved' THEN now() ELSE resolved_at END
         WHERE id = $2 AND handler_org_id = $3 AND status = ANY($4::text[])
         RETURNING id, status, resolved_at`,
        [status, id, req.user.orgId, ALLOWED_FROM[status]]
      );

      if (updated.rowCount === 0) {
        // Why did it fail? Not yours or not found (404), or yours but in the wrong state (409).
        const visible = await client.query(
          "SELECT status FROM complaints_visible WHERE id = $1 AND handler_org_id = $2",
          [id, req.user.orgId]
        );
        await client.query("ROLLBACK");
        if (visible.rowCount === 0) {
          return res.status(404).json({ error: "Complaint not found" });
        }
        return res.status(409).json({
          error: `Cannot move from ${visible.rows[0].status} to ${status}`,
        });
      }

      await client.query(
        `INSERT INTO status_history (complaint_id, status, note, changed_by_user_id)
         VALUES ($1, $2, $3, $4)`,
        [id, status, cleanNote, req.user.id]
      );
      await client.query("COMMIT");
      res.json({ complaint_id: id, status: updated.rows[0].status });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("status update failed:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    } finally {
      client.release();
    }
  }
);

module.exports = router;

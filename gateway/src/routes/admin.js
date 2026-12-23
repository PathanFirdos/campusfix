// Admin endpoints.
//
// POST /admin/complaints/:id/reveal   body: { "reason": "at least 20 characters" }
//
// Rules:
//  1. Only super_admin can open an identity.
//  2. A reason is required, and it is written to audit_log in the SAME transaction as the read.
//     If anything fails, nothing is revealed and nothing is logged.
//  3. A super_admin cannot open the identity behind a complaint about themselves or about anyone
//     they report to (the complaint is hidden from them by the view complaints_visible, so they get
//     "not found").
const express = require("express");
const { pool } = require("../db");
const { requireAuth, requireRole } = require("../auth");

const router = express.Router();

router.post(
  "/complaints/:id/reveal",
  requireAuth,
  requireRole("super_admin"),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: "invalid complaint id" });
    }
    const reason =
      typeof (req.body || {}).reason === "string" ? req.body.reason.trim().slice(0, 500) : "";
    if (reason.length < 20) {
      return res.status(400).json({ error: "reason is required (at least 20 characters)" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId || "")]);

      // Is this complaint visible to this person? (The accused must not open it.)
      const visible = await client.query("SELECT 1 FROM complaints_visible WHERE id = $1", [id]);
      if (visible.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Complaint not found" });
      }

      // Log first, then read, in one transaction.
      await client.query(
        "INSERT INTO audit_log (user_id, action, complaint_id, reason) VALUES ($1, 'identity_reveal', $2, $3)",
        [req.user.id, id, reason]
      );
      const who = await client.query(
        `SELECT u.id, u.name, u.email, u.user_type, u.department
         FROM complaint_identity i JOIN users u ON u.id = i.user_id
         WHERE i.complaint_id = $1`,
        [id]
      );
      await client.query("COMMIT");
      res.json({ complaint_id: id, reporter: who.rows[0] || null });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("reveal failed:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    } finally {
      client.release();
    }
  }
);

module.exports = router;

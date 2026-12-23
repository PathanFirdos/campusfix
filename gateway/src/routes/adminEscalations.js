// Admin approval of escalations to Principal or Director.
//
// How the MCP tool leaves a complaint when it goes to Principal or Director:
//   - complaints.status = 'escalation_pending_approval', escalation_level + 1
//   - handler_org_id is NOT changed yet
//   - a row in escalations (needs_approval = true, approved_by empty)
// This file finishes that story:
//   GET  /admin/escalations/pending            list what waits
//   POST /admin/escalations/:complaintId/approve   handler becomes the target, status goes back to what it was
//   POST /admin/escalations/:complaintId/reject    handler stays, status goes back, escalation_level goes back by 1
//
// Who: admin and super_admin. Complaints about the caller, or about anyone the caller reports to, are hidden
// by the view complaints_visible. The person who is escalating (the current handler) never decides it either.
// Every decision writes status_history and audit_log in the same transaction.
const express = require("express");
const { pool } = require("../db");
const { requireAuth, requireRole } = require("../auth");

const router = express.Router();
const PENDING = "escalation_pending_approval";
const ADMINS = ["admin", "super_admin"];

// GET /admin/escalations/pending
router.get("/escalations/pending", requireAuth, requireRole(...ADMINS), async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId || "")]);
    const result = await client.query(
      `SELECT DISTINCT ON (e.complaint_id)
              e.complaint_id, e.level, e.reason, e.created_at,
              fo.role AS from_role, t.role AS to_role,
              v.category_code, v.priority, v.text
       FROM escalations e
       JOIN complaints_visible v ON v.id = e.complaint_id AND v.status = $1
       JOIN org_chart fo ON fo.id = e.from_org_id
       JOIN org_chart t ON t.id = e.to_org_id
       WHERE e.needs_approval AND e.approved_by IS NULL
         AND e.from_org_id IS DISTINCT FROM $2::int
       ORDER BY e.complaint_id, e.id DESC`,
      [PENDING, Number(req.user.orgId) || null]
    );
    await client.query("COMMIT");
    res.json({ pending: result.rows });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("pending list failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    client.release();
  }
});

async function decide(req, res, approve) {
  const id = Number(req.params.complaintId);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "invalid complaint id" });
  }
  const note =
    typeof (req.body || {}).note === "string" ? req.body.note.trim().slice(0, 500) : "";
  if (!approve && note.length < 10) {
    return res.status(400).json({ error: "a note of at least 10 characters is required to reject" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId || "")]);

    // Visible to this person? (Complaints about the caller are hidden.)
    const visible = await client.query("SELECT status FROM complaints_visible WHERE id = $1", [id]);
    if (visible.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Complaint not found" });
    }
    if (visible.rows[0].status !== PENDING) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This complaint is not waiting for approval" });
    }

    const esc = await client.query(
      `SELECT e.id, e.to_org_id, e.from_org_id, o.role AS to_role
       FROM escalations e JOIN org_chart o ON o.id = e.to_org_id
       WHERE e.complaint_id = $1 ORDER BY e.id DESC LIMIT 1`,
      [id]
    );
    // The status before the escalation waited: the last status that is not "pending".
    const prev = await client.query(
      "SELECT status FROM status_history WHERE complaint_id = $1 AND status <> $2 ORDER BY id DESC LIMIT 1",
      [id, PENDING]
    );
    if (esc.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "No escalation found for this complaint" });
    }
    const previousStatus = prev.rows[0] ? prev.rows[0].status : "open";
    const target = esc.rows[0];
    // The handler who is escalating cannot approve or reject their own escalation.
    if (Number(req.user.orgId) === target.from_org_id) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "You handle this complaint, so another admin must decide this escalation" });
    }

    let updated;
    if (approve) {
      updated = await client.query(
        `UPDATE complaints SET handler_org_id = $1, status = $2
         WHERE id = $3 AND status = $4 RETURNING id`,
        [target.to_org_id, previousStatus, id, PENDING]
      );
      if (updated.rowCount) {
        await client.query("UPDATE escalations SET approved_by = $1 WHERE id = $2", [req.user.id, target.id]);
      }
    } else {
      updated = await client.query(
        `UPDATE complaints SET status = $1, escalation_level = GREATEST(escalation_level - 1, 0)
         WHERE id = $2 AND status = $3 RETURNING id`,
        [previousStatus, id, PENDING]
      );
    }
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This complaint is not waiting for approval" });
    }

    const text = approve
      ? `Escalation to ${target.to_role} approved${note ? ": " + note : ""}`
      : `Escalation to ${target.to_role} rejected: ${note}`;
    await client.query(
      "INSERT INTO status_history (complaint_id, status, note, changed_by_user_id) VALUES ($1, $2, $3, $4)",
      [id, previousStatus, text, req.user.id]
    );
    await client.query(
      "INSERT INTO audit_log (user_id, action, complaint_id, reason) VALUES ($1, $2, $3, $4)",
      [req.user.id, approve ? "escalation_approved" : "escalation_rejected", id, note || null]
    );
    await client.query("COMMIT");
    res.json({ complaint_id: id, decision: approve ? "approved" : "rejected", status: previousStatus });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("escalation decision failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    client.release();
  }
}

router.post("/escalations/:complaintId/approve", requireAuth, requireRole(...ADMINS), (req, res) => decide(req, res, true));
router.post("/escalations/:complaintId/reject", requireAuth, requireRole(...ADMINS), (req, res) => decide(req, res, false));

module.exports = router;

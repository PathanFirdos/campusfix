// Safety net: complaints that have no handler must never sit unseen.
//
//   GET  /admin/complaints/unassigned       open complaints with no handler
//   GET  /admin/org-roles                   the org chart (id, role, name) for the "assign to" list
//   POST /admin/complaints/:id/assign       body: { "handler_org_id": 5, "note"?: "..." }
//
// Who: admin and super_admin. Complaints about the caller, or about anyone the caller reports to, are hidden
// by the view complaints_visible.
// An assignment writes status_history and audit_log in the same transaction.
// A complaint cannot go to the person it is about (database check handler_not_accused) or to anyone who
// reports to that person, because they could not see it (function is_self_or_subordinate).
const express = require("express");
const { pool } = require("../db");
const { requireAuth, requireRole } = require("../auth");

const router = express.Router();
const ADMINS = ["admin", "super_admin"];

async function withOrg(req, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.org_id', $1, true)", [String(req.user.orgId || "")]);
    const out = await work(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

router.get("/complaints/unassigned", requireAuth, requireRole(...ADMINS), async (req, res) => {
  try {
    const rows = await withOrg(req, async (client) => {
      const r = await client.query(
        `SELECT id, category_code, priority, created_at, left(text, 300) AS text
         FROM complaints_visible
         WHERE handler_org_id IS NULL AND status = 'open'
         ORDER BY created_at LIMIT 50`
      );
      return r.rows;
    });
    res.json({ complaints: rows });
  } catch (err) {
    console.error("unassigned list failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

router.get("/org-roles", requireAuth, requireRole(...ADMINS), async (req, res) => {
  try {
    const r = await pool.query("SELECT id, role, name FROM org_chart ORDER BY id");
    res.json({ people: r.rows });
  } catch (err) {
    console.error("org roles failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

router.post("/complaints/:id/assign", requireAuth, requireRole(...ADMINS), async (req, res) => {
  const id = Number(req.params.id);
  const orgId = Number((req.body || {}).handler_org_id);
  if (!Number.isInteger(id) || id < 1 || !Number.isInteger(orgId) || orgId < 1) {
    return res.status(400).json({ error: "complaint id and handler_org_id must be whole numbers" });
  }
  const note =
    typeof (req.body || {}).note === "string" ? req.body.note.trim().slice(0, 500) : "";

  try {
    const result = await withOrg(req, async (client) => {
      const visible = await client.query(
        "SELECT status, handler_org_id FROM complaints_visible WHERE id = $1", [id]
      );
      if (visible.rowCount === 0) return { code: 404, error: "Complaint not found" };
      if (visible.rows[0].status !== "open" || visible.rows[0].handler_org_id !== null) {
        return { code: 409, error: "This complaint already has a handler" };
      }
      const org = await client.query("SELECT role FROM org_chart WHERE id = $1", [orgId]);
      if (org.rowCount === 0) return { code: 400, error: "No such person in the org chart" };
      const conflict = await client.query(
        "SELECT is_self_or_subordinate($1::int, about_org_id) AS conflict FROM complaints WHERE id = $2 AND about_org_id IS NOT NULL",
        [orgId, id]
      );
      if (conflict.rows[0] && conflict.rows[0].conflict) {
        return { code: 400, error: "A complaint cannot be handled by the person it is about, or by someone who reports to that person" };
      }

      await client.query(
        `UPDATE complaints c
         SET handler_org_id = $1,
             due_at = COALESCE(c.due_at, now() + make_interval(hours =>
               (SELECT deadline_hours FROM categories k WHERE k.category_code = c.category_code)))
         WHERE c.id = $2`,
        [orgId, id]
      );
      await client.query(
        "INSERT INTO status_history (complaint_id, status, note, changed_by_user_id) VALUES ($1, 'open', $2, $3)",
        [id, `Assigned by an admin to ${org.rows[0].role}${note ? ": " + note : ""}`, req.user.id]
      );
      await client.query(
        "INSERT INTO audit_log (user_id, action, complaint_id, reason) VALUES ($1, 'manual_assign', $2, $3)",
        [req.user.id, id, note || null]
      );
      return { ok: true, role: org.rows[0].role };
    });
    if (result.error) return res.status(result.code).json({ error: result.error });
    res.json({ complaint_id: id, handler_role: result.role });
  } catch (err) {
    if (err.code === "23514") {
      // the check handler_not_accused: a complaint cannot go to the person it is about
      return res.status(400).json({ error: "A complaint cannot be handled by the person it is about" });
    }
    console.error("assign failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;

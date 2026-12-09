// POST /complaints/:id/confirm   body: { "fixed": true | false, "note"?: "..." }
//
// Only the person who reported the complaint (found through complaint_identity) can do this.
// A resolved complaint becomes:  fixed = true  -> closed,   fixed = false -> reopened.
// Privacy: the status_history row leaves changed_by_user_id EMPTY, so history never reveals the reporter.
const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

router.post("/:id/confirm", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "invalid complaint id" });
  }
  const { fixed, note } = req.body || {};
  if (typeof fixed !== "boolean") {
    return res.status(400).json({ error: "fixed must be true or false" });
  }
  const cleanNote =
    typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // One UPDATE checks "is this my complaint" and "is it resolved" together.
    const updated = await client.query(
      `UPDATE complaints c
       SET status = CASE WHEN $1::boolean THEN 'closed' ELSE 'reopened' END,
           closed_at = CASE WHEN $1::boolean THEN now() ELSE c.closed_at END,
           resolved_at = CASE WHEN $1::boolean THEN c.resolved_at ELSE NULL END
       FROM complaint_identity i
       WHERE i.complaint_id = c.id
         AND i.user_id = $2
         AND c.id = $3
         AND c.status = 'resolved'
       RETURNING c.id, c.status`,
      [fixed, req.user.id, id]
    );

    if (updated.rowCount === 0) {
      // Not yours or not found (404), or yours but not resolved yet (409).
      const mine = await client.query(
        `SELECT c.status FROM complaints c
         JOIN complaint_identity i ON i.complaint_id = c.id
         WHERE c.id = $1 AND i.user_id = $2`,
        [id, req.user.id]
      );
      await client.query("ROLLBACK");
      if (mine.rowCount === 0) {
        return res.status(404).json({ error: "Complaint not found" });
      }
      return res.status(409).json({
        error: `Only a resolved complaint can be confirmed (this one is ${mine.rows[0].status})`,
      });
    }

    await client.query(
      "INSERT INTO status_history (complaint_id, status, note) VALUES ($1, $2, $3)",
      [id, updated.rows[0].status, cleanNote || (fixed ? "Reporter confirmed the fix" : "Reporter says not fixed")]
    );
    await client.query("COMMIT");
    res.json({ complaint_id: id, status: updated.rows[0].status });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("confirm failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    client.release();
  }
});

module.exports = router;

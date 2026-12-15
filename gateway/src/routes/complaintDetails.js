// POST /complaints/:id/details   body: { "detail": "at least 5 characters", "about_role"?: "HOD", "about_department"?: "IT" }
//
// Why: when the AI cannot find the right handler (for example the complaint is about "staff" and
// names no role), the complaint is saved with NO handler and the reporter gets a question.
// This endpoint lets the reporter answer. The answer is added to the complaint text and routing runs again.
//
// Rules:
//  1. Only the reporter (found through complaint_identity) can add a detail. Anyone else gets 404.
//  2. Only a complaint that is still open and has no handler (409 otherwise).
//  3. If the AI service is down, nothing is changed (502), so the reporter can try again.
const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

function clean(value, max) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

router.post("/:id/details", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "invalid complaint id" });
  }
  const body = req.body || {};
  const detail = clean(body.detail, 500);
  if (!detail || detail.length < 5) {
    return res.status(400).json({ error: "detail must be at least 5 characters" });
  }
  const newRole = clean(body.about_role, 100);
  const newDepartment = clean(body.about_department, 100);

  // Step 1: is it my complaint, and is it still waiting for a handler?
  let row;
  try {
    const found = await pool.query(
      `SELECT c.text, c.language, c.department, c.location, c.skip_levels, c.status, c.handler_org_id,
              c.about_role, c.about_department
       FROM complaints c JOIN complaint_identity i ON i.complaint_id = c.id
       WHERE c.id = $1 AND i.user_id = $2`,
      [id, req.user.id]
    );
    row = found.rows[0];
  } catch (err) {
    console.error("details lookup failed:", err.message);
    return res.status(500).json({ error: "Something went wrong" });
  }
  if (!row) return res.status(404).json({ error: "Complaint not found" });
  if (row.handler_org_id !== null || row.status !== "open") {
    return res.status(409).json({ error: "This complaint already has a handler" });
  }

  // What the reporter says now wins. Otherwise we keep what was saved with the complaint.
  const aboutRole = newRole || row.about_role;
  const aboutDepartment = newDepartment || row.about_department;

  // Step 2: route again with the new detail. Nothing is saved until this works.
  const combined = `${row.text}\n\nMore detail from the reporter: ${detail}`;
  let route;
  try {
    const aiResponse = await fetch(`${AI_SERVICE_URL}/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        complaint_id: id,
        text: combined,
        language: row.language,
        department: row.department,
        submitter_org_id: req.user.orgId,
        location: row.location,
        about_role: aboutRole,
        about_department: aboutDepartment,
        skip_levels: row.skip_levels,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!aiResponse.ok) throw new Error(`AI service answered ${aiResponse.status}`);
    route = await aiResponse.json();
  } catch (err) {
    console.error("re-routing failed:", err.message);
    return res.status(502).json({ error: "Could not check this right now. Please try again in a minute." });
  }

  // Step 3: save the new text and the routing result. It may still have no handler (then we ask again).
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE complaints
       SET text = $1, category_code = $2, handler_org_id = $3, about_org_id = $4, priority = $5,
           about_role = $7, about_department = $8,
           due_at = now() + make_interval(hours => (SELECT deadline_hours FROM categories WHERE category_code = $2))
       WHERE id = $6 AND handler_org_id IS NULL AND status = 'open'
       RETURNING due_at`,
      [combined, route.category_code, route.handler_org_id, route.about_org_id, route.priority, id,
       aboutRole, aboutDepartment]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This complaint already has a handler" });
    }
    // changed_by_user_id stays empty on purpose: history must never reveal the reporter.
    await client.query(
      "INSERT INTO status_history (complaint_id, status, note) VALUES ($1, 'open', $2)",
      [id, route.handler_org_id ? "Reporter added a detail; complaint assigned" : "Reporter added a detail"]
    );
    await client.query("COMMIT");
    res.json({
      complaint_id: id,
      status: "open",
      category_code: route.category_code,
      handler_role: route.handler_role,
      priority: route.priority,
      due_at: updated.rows[0].due_at,
      affected_count: route.affected_count,
      needs_clarification: route.needs_clarification,
      clarification_question: route.clarification_question,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("saving detail failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    client.release();
  }
});

module.exports = router;

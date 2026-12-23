// Complaint endpoints.
//
// Privacy rule: the complaints table has NO reporter column.
// The reporter is stored only in complaint_identity, and nothing here sends it back to a handler.
const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

function clean(value, max) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

// POST /complaints
// body: { text, language?, department?, location?, about_role?, about_department?, skip_levels?, category_code?, is_anonymous? }
router.post("/", requireAuth, async (req, res) => {
  const body = req.body || {};
  const text = clean(body.text, 2000);
  if (!text || text.length < 10) {
    return res.status(400).json({ error: "text must be at least 10 characters" });
  }
  const skipLevels = body.skip_levels === undefined ? 0 : body.skip_levels;
  if (!Number.isInteger(skipLevels) || skipLevels < 0 || skipLevels > 3) {
    return res.status(400).json({ error: "skip_levels must be a whole number from 0 to 3" });
  }
  const language = clean(body.language, 20) || "English";
  const location = clean(body.location, 200);
  const isAnonymous = body.is_anonymous === true;
  // Who is it about? The role, and the department of that person (empty = the reporter's own department).
  const aboutRole = clean(body.about_role, 100);
  const aboutDepartment = clean(body.about_department, 100);

  // Step 1: save the complaint and the reporter's identity together, or neither (a transaction).
  const client = await pool.connect();
  let complaintId;
  let department = clean(body.department, 100);
  try {
    await client.query("BEGIN");
    if (!department) {
      const u = await client.query("SELECT department FROM users WHERE id = $1", [req.user.id]);
      department = u.rows[0] ? u.rows[0].department : null;
    }
    const inserted = await client.query(
      `INSERT INTO complaints (text, language, department, location, skip_levels, is_anonymous,
                               about_role, about_department)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [text, language, department, location, skipLevels, isAnonymous, aboutRole, aboutDepartment]
    );
    complaintId = inserted.rows[0].id;
    await client.query(
      "INSERT INTO complaint_identity (complaint_id, user_id) VALUES ($1, $2)",
      [complaintId, req.user.id]
    );
    // changed_by_user_id stays empty on purpose: history must never reveal the reporter.
    await client.query(
      "INSERT INTO status_history (complaint_id, status, note) VALUES ($1, 'open', 'Complaint submitted')",
      [complaintId]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("saving complaint failed:", err.message);
    return res.status(500).json({ error: "Could not save the complaint" });
  } finally {
    client.release();
  }

  // Step 2: ask the AI service who should handle it.
  let route;
  try {
    const aiResponse = await fetch(`${AI_SERVICE_URL}/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        complaint_id: complaintId,
        text,
        language,
        department,
        submitter_org_id: req.user.orgId,
        location,
        about_role: aboutRole,
        about_department: aboutDepartment,
        skip_levels: skipLevels,
        category_code: clean(body.category_code, 50),
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!aiResponse.ok) throw new Error(`AI service answered ${aiResponse.status}`);
    route = await aiResponse.json();
  } catch (err) {
    // The complaint is safe in the database. Routing can be retried later.
    console.error("routing failed:", err.message);
    return res.status(202).json({
      complaint_id: complaintId,
      status: "open",
      routing: "pending",
      message: "Your complaint is saved. It will be routed shortly.",
    });
  }

  // Step 3: save the routing result and the deadline.
  try {
    const updated = await pool.query(
      `UPDATE complaints c
       SET category_code = $1, handler_org_id = $2, about_org_id = $3, priority = $4,
           due_at = now() + make_interval(hours => cat.deadline_hours)
       FROM (SELECT deadline_hours FROM categories WHERE category_code = $1) AS cat
       WHERE c.id = $5
       RETURNING c.due_at`,
      [route.category_code, route.handler_org_id, route.about_org_id, route.priority, complaintId]
    );
    // Step 4: answer the reporter. No handler id, no accused id.
    return res.status(201).json({
      complaint_id: complaintId,
      status: "open",
      category_code: route.category_code,
      handler_role: route.handler_role,
      priority: route.priority,
      due_at: updated.rows[0] ? updated.rows[0].due_at : null,
      affected_count: route.affected_count,
      needs_clarification: route.needs_clarification,
      clarification_question: route.clarification_question,
    });
  } catch (err) {
    console.error("saving route failed:", err.message);
    return res.status(500).json({ error: "Complaint saved, but the routing result could not be stored" });
  }
});

// GET /complaints/mine : the logged-in user's own complaints
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.category_code, c.status, c.priority, c.created_at, c.due_at,
              c.is_anonymous, o.role AS handler_role
       FROM complaints c
       JOIN complaint_identity i ON i.complaint_id = c.id
       LEFT JOIN org_chart o ON o.id = c.handler_org_id
       WHERE i.user_id = $1
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    res.json({ complaints: result.rows });
  } catch (err) {
    console.error("listing complaints failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// POST /complaints/:id/cancel : the reporter withdraws their own complaint before work starts.
// Nothing is deleted. changed_by_user_id stays empty so history never reveals the reporter.
router.post("/:id/cancel", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "invalid complaint id" });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE complaints c SET status = 'cancelled'
       FROM complaint_identity i
       WHERE c.id = $1 AND i.complaint_id = c.id AND i.user_id = $2 AND c.status = 'open'
       RETURNING c.id`,
      [id, req.user.id]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This complaint cannot be cancelled" });
    }
    await client.query(
      "INSERT INTO status_history (complaint_id, status, note) VALUES ($1, 'cancelled', 'Cancelled by the reporter')",
      [id]
    );
    await client.query("COMMIT");
    res.json({ complaint_id: id, status: "cancelled" });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("cancel failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    client.release();
  }
});

module.exports = router;

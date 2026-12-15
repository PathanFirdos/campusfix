// Public information for the Home page. No login needed.
//
//   GET /public/leadership : the people a student may want to know (Director, Principal, Dean, Registrar, HODs).
//   GET /public/routing    : who handles each category, the deadline, and who comes next.
//
// Privacy rule: we choose the columns by name. Leadership returns ONLY name, role and department
// (no id, no email, no phone). Routing returns no complaint data at all, only the rules.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { pool } = require("../db");

const router = express.Router();

// The list is by role, not by id, so it stays right if the org chart is re-seeded.
const LEADERSHIP_ROLES = ["Director", "Principal", "Dean Academics", "Registrar", "HOD"];

const infoLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Try again in a minute." },
});

router.get("/leadership", infoLimiter, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT name, role, department
       FROM org_chart
       WHERE role = ANY($1::text[])
       ORDER BY array_position($1::text[], role), department`,
      [LEADERSHIP_ROLES]
    );
    res.json({ people: result.rows });
  } catch (err) {
    console.error("public leadership failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

router.get("/routing", infoLimiter, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT category_code, first_handler_role, escalation_1, escalation_2, deadline_hours
       FROM categories
       ORDER BY deadline_hours, category_code`
    );
    res.json({ categories: result.rows });
  } catch (err) {
    console.error("public routing failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;

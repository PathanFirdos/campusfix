// POST /auth/register   body: { name, email, password, user_type, department }
//
// Security rule: self sign-up ALWAYS creates a normal account (access_role 'user', no org_id).
// The role is written in the SQL, never read from the request. Handler and admin accounts
// come only from the college (seed data). There is no email verification yet.
const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { pool } = require("../db");
const { signToken } = require("../auth");

const router = express.Router();
const USER_TYPES = ["student", "faculty"];
const DEPARTMENTS = ["CSE", "IT", "ENTC"];

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-up attempts. Try again in 15 minutes." },
});

router.post("/register", registerLimiter, async (req, res) => {
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: "Name must be 2 to 80 characters" });
  }
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email" });
  }
  // bcrypt reads only the first 72 bytes of a password
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Password must be 8 to 72 characters" });
  }
  if (!USER_TYPES.includes(body.user_type)) {
    return res.status(400).json({ error: "Choose student or faculty" });
  }
  if (!DEPARTMENTS.includes(body.department)) {
    return res.status(400).json({ error: "Choose a department" });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, user_type, department, access_role)
       VALUES ($1, $2, $3, $4, $5, 'user')
       RETURNING id, name, user_type, department, org_id, access_role`,
      [name, email, hash, body.user_type, body.department]
    );
    const { org_id, ...user } = result.rows[0];
    res.status(201).json({ token: signToken({ ...user, org_id }), user });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with this email already exists" });
    }
    console.error("register failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;

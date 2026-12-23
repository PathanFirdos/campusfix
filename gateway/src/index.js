// Load .env from the main campusfix folder BEFORE the other files read process.env.
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", "..", ".env") });

const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("./db");
const { signToken, requireAuth } = require("./auth");
const { loginLimiter } = require("./rateLimit");
const { startRetryJob } = require("./retryRouting");

const app = express();
app.set("trust proxy", 1); // nginx is in front
app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.get("/health/db", async (req, res) => {
  try {
    const result = await pool.query("SELECT count(*)::int AS people FROM org_chart");
    res.json({ status: "ok", org_chart_rows: result.rows[0].people });
  } catch (err) {
    res.status(503).json({ error: "Database not available" });
  }
});

// POST /auth/login   body: { "email": "...", "password": "..." }
app.post("/auth/login", loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "email and password are required" });
  }
  try {
    const result = await pool.query(
      `SELECT id, name, email, password_hash, user_type, department, org_id, access_role
       FROM users WHERE email = $1`,
      [email.trim().toLowerCase()]
    );
    const user = result.rows[0];
    const ok = user && (await bcrypt.compare(password, user.password_hash));
    // Same message for "no such user" and "wrong password", so nobody can find out which emails exist.
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    res.json({
      token: signToken(user),
      user: {
        id: user.id,
        name: user.name,
        user_type: user.user_type,
        department: user.department,
        access_role: user.access_role,
      },
    });
  } catch (err) {
    console.error("login failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// GET /me   header: Authorization: Bearer <token>
app.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.use("/complaints", require("./routes/complaints"));
app.use("/handler", require("./routes/handler"));
app.use("/handler", require("./routes/handlerStatus"));
app.use("/complaints", require("./routes/reporterConfirm"));
app.use("/complaints", require("./routes/complaintDetails"));
app.use("/admin", require("./routes/admin"));
app.use("/admin", require("./routes/adminEscalations"));
app.use("/admin", require("./routes/adminUnassigned"));
app.use("/public", require("./routes/publicStats"));
app.use("/public", require("./routes/publicInfo"));
app.use("/auth", require("./routes/register"));


const PORT = Number(process.env.GATEWAY_PORT || 3000);
if (require.main === module) {
    app.listen(PORT, () => {
    console.log(`CampusFix gateway listening on http://localhost:${PORT}`);
    startRetryJob();
  });
}

module.exports = app; // so tests can import the app without starting the server

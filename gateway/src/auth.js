// JWT = JSON Web Token. After login the server gives the user a token signed with a secret.
// The user sends it back on every request, and the server checks the signature.
// A JWT is signed, NOT encrypted: never put secrets inside it.
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("Set JWT_SECRET in .env (at least 32 characters). See the setup steps.");
}

function signToken(user) {
  return jwt.sign(
    { role: user.access_role, org_id: user.org_id },
    JWT_SECRET,
    { subject: String(user.id), expiresIn: "8h", algorithm: "HS256" }
  );
}

// Middleware 1: who is calling? Reads "Authorization: Bearer <token>".
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Login required" });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    req.user = { id: Number(payload.sub), role: payload.role, orgId: payload.org_id };
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Middleware 2: is this role allowed? Use after requireAuth.
// Example: app.get("/admin/x", requireAuth, requireRole("admin", "super_admin"), handler)
function requireRole(...allowed) {
  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have permission" });
    }
    next();
  };
}

module.exports = { signToken, requireAuth, requireRole };

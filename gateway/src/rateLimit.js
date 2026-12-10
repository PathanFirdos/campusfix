// Limits how many FAILED logins one IP address can make.
// After 10 failures in 15 minutes the gateway answers 429 (Too Many Requests).
// Successful logins are not counted, so normal users are never blocked.
// The counter lives in memory: it resets when the gateway restarts, and each gateway copy counts alone.
const rateLimit = require("express-rate-limit");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT || 10),
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many failed logins. Try again in 15 minutes." },
});

module.exports = { loginLimiter };
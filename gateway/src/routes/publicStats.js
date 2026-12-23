// GET /public/stats : public numbers, no login needed.
//
// Privacy rule: a small number can point to one person. "1 complaint about the HOD of ENTC"
// is almost a name. So a category is shown only when it has at least MIN_PUBLIC_COUNT complaints
// (default 5). Smaller categories are not listed. Their sum is shown as "other_categories" only if that sum
// is also at least MIN_PUBLIC_COUNT; otherwise it is null.
// "resolved" is shown as a number only when it is at least MIN_PUBLIC_COUNT; otherwise it says "<5".
// We do NOT return a grand total, because "grand total minus the shown rows" would reveal the hidden sum.
//
// Limits (write them in the README): a threshold is not a full guarantee. Someone who watches the numbers
// over time can see when a category crosses 5. With the small demo data most categories are hidden.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { pool } = require("../db");

const router = express.Router();
const MIN_PUBLIC_COUNT = Number(process.env.MIN_PUBLIC_COUNT || 5);

// This endpoint needs no login, so it gets its own limit.
const statsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Try again in a minute." },
});

router.get("/stats", statsLimiter, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT category_code,
              count(*)::int AS total,
              count(*) FILTER (WHERE status IN ('resolved', 'closed'))::int AS resolved
       FROM complaints
       WHERE category_code IS NOT NULL AND status <> 'cancelled'
       GROUP BY category_code
       ORDER BY total DESC, category_code`
    );

    const categories = [];
    let hiddenTotal = 0;
    for (const row of result.rows) {
      if (row.total >= MIN_PUBLIC_COUNT) {
        categories.push({
          category_code: row.category_code,
          total: row.total,
          resolved: row.resolved >= MIN_PUBLIC_COUNT ? row.resolved : `<${MIN_PUBLIC_COUNT}`,
        });
      } else {
        hiddenTotal += row.total;
      }
    }

    res.json({
      minimum_shown: MIN_PUBLIC_COUNT,
      categories,
      other_categories: hiddenTotal >= MIN_PUBLIC_COUNT ? hiddenTotal : null,
    });
  } catch (err) {
    console.error("public stats failed:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;

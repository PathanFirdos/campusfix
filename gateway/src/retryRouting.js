// Retry job: routes complaints that were saved but never routed.
//
// Why: POST /complaints saves the complaint first and then asks the AI service. If the AI service
// is down or slow, the answer is "202 routing pending" and the complaint has no category and no handler.
// This job finds those complaints and tries again.
//
// Which complaints: category_code IS NULL and handler_org_id IS NULL.
//   A complaint that WAS routed but needs clarification has a category, so it is not retried forever.
//   Complaints older than 7 days are left alone (something is wrong with them; a human should look).
//   Complaints younger than 2 minutes are skipped, so we never race with the original request (60 s timeout).
//
// Limits (write them in the README):
//   - The retry uses the saved text, language, department, location, skip_levels, about_role and
//     about_department. The category_code hint that a caller may have sent is not stored,
//     so the classifier has to choose the category from the text alone.
//   - The job runs inside the gateway process. With several gateway copies, each would run it.
//     The UPDATE only writes while handler_org_id is still empty, but the duplicate check could run twice.
const { pool } = require("./db");

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const INTERVAL_MS = Number(process.env.RETRY_INTERVAL_SECONDS || 60) * 1000;
const MIN_AGE_SECONDS = 120;
const BATCH = 5;

let running = false; // never start a second run while one is still going

async function routeOne(row) {
  const aiResponse = await fetch(`${AI_SERVICE_URL}/route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaint_id: row.id,
      text: row.text,
      language: row.language,
      department: row.department,
      submitter_org_id: row.submitter_org_id,
      location: row.location,
      about_role: row.about_role,
      about_department: row.about_department,
      skip_levels: row.skip_levels,
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!aiResponse.ok) throw new Error(`AI service answered ${aiResponse.status}`);
  const route = await aiResponse.json();

  await pool.query(
    `UPDATE complaints c
     SET category_code = $1, handler_org_id = $2, about_org_id = $3, priority = $4,
         due_at = now() + make_interval(hours => cat.deadline_hours)
     FROM (SELECT deadline_hours FROM categories WHERE category_code = $1) AS cat
     WHERE c.id = $5 AND c.handler_org_id IS NULL AND c.category_code IS NULL`,
    [route.category_code, route.handler_org_id, route.about_org_id, route.priority, row.id]
  );
}

async function retryPending() {
  if (running) return;
  running = true;
  try {
    const pending = await pool.query(
      `SELECT c.id, c.text, c.language, c.department, c.location, c.skip_levels,
              c.about_role, c.about_department, u.org_id AS submitter_org_id
       FROM complaints c
       JOIN complaint_identity i ON i.complaint_id = c.id
       JOIN users u ON u.id = i.user_id
       WHERE c.category_code IS NULL AND c.handler_org_id IS NULL
         AND c.created_at < now() - make_interval(secs => $1)
         AND c.created_at > now() - interval '7 days'
       ORDER BY c.id
       LIMIT $2`,
      [MIN_AGE_SECONDS, BATCH]
    );
    for (const row of pending.rows) {
      try {
        await routeOne(row);
        console.log(`retry job: complaint ${row.id} routed`);
      } catch (err) {
        console.error(`retry job: complaint ${row.id} still pending (${err.message})`);
      }
    }
  } catch (err) {
    console.error("retry job failed:", err.message);
  } finally {
    running = false;
  }
}

function startRetryJob() {
  const timer = setInterval(retryPending, INTERVAL_MS);
  timer.unref(); // the timer must not keep the process alive on its own
  console.log(`retry job: checking for unrouted complaints every ${INTERVAL_MS / 1000} seconds`);
}

module.exports = { startRetryJob, retryPending };

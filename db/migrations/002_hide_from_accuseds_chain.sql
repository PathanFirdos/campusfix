-- Run once on a database that already exists. A fresh database gets this from schema.sql.
-- Safe to run twice.
--
-- Why: until now a complaint was hidden only from the person it is about. The accused's subordinates
-- could still read it, approve or reject its escalation, assign it, or ask for the reporter's name.
-- Now a complaint is hidden from the accused AND from everyone who reports to the accused.
-- Handlers are not affected: a handler is the accused's manager, never a subordinate.
--
-- Also: the Director becomes super_admin. A complaint about the Registrar or the Principal has no one
-- else who is allowed to decide its escalation or open the reporter's identity.
-- To undo that part only:  UPDATE users SET access_role = 'handler' WHERE org_id = 1;
BEGIN;

-- Is `viewer` the same person as `accused`, or does `viewer` report (directly or higher up) to `accused`?
-- It walks UP the org chart from the viewer. The limit of 20 steps stops a broken chart from looping.
CREATE OR REPLACE FUNCTION is_self_or_subordinate(viewer INT, accused INT)
RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    WITH RECURSIVE chain(id, depth) AS (
        SELECT viewer, 0
        UNION ALL
        SELECT o.reports_to_id, c.depth + 1
        FROM chain c JOIN org_chart o ON o.id = c.id
        WHERE o.reports_to_id IS NOT NULL AND c.depth < 20
    )
    SELECT EXISTS (SELECT 1 FROM chain WHERE id = accused)
$$;

DROP VIEW IF EXISTS complaints_visible;
CREATE VIEW complaints_visible AS
SELECT *
FROM complaints
WHERE about_org_id IS NULL
   OR NOT is_self_or_subordinate(NULLIF(current_setting('app.org_id', true), '')::int, about_org_id);

UPDATE users SET access_role = 'super_admin'
WHERE access_role = 'handler'
  AND org_id IN (SELECT id FROM org_chart WHERE role = 'Director');

COMMIT;

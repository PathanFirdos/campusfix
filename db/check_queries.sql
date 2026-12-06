-- Quick checks. Run each one in psql or DBeaver.

-- 1. Who is the manager of the CSE HOD? (expected: Dean Academics)
SELECT m.role AS manager_role
FROM org_chart o JOIN org_chart m ON m.id = o.reports_to_id
WHERE o.role = 'HOD' AND o.department = 'CSE';

-- 2. The full chain above the CSE class teacher
WITH RECURSIVE chain AS (
    SELECT id, name, role, reports_to_id, 0 AS level FROM org_chart WHERE role = 'Class Teacher' AND department = 'CSE'
    UNION ALL
    SELECT o.id, o.name, o.role, o.reports_to_id, c.level + 1
    FROM org_chart o JOIN chain c ON o.id = c.reports_to_id
)
SELECT level, role, name FROM chain ORDER BY level;

-- 3. Row counts
SELECT 'org_chart' AS tbl, count(*) FROM org_chart
UNION ALL SELECT 'categories', count(*) FROM categories
UNION ALL SELECT 'users', count(*) FROM users;

-- 4. The accused-is-never-the-handler rule (expected: this INSERT FAILS with handler_not_accused)
-- INSERT INTO complaints (category_code, text, about_org_id, handler_org_id)
-- VALUES ('HOD_COMPLAINT', 'test', 17, 17);

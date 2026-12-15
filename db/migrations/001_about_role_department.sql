-- Run once on a database that already exists. A fresh database gets these columns from schema.sql.
-- Safe to run twice (IF NOT EXISTS).
--
-- Why: the routing service must know the department of the person complained about, and the retry
-- job and the "add a detail" answer must be able to use the role the reporter named.
-- The complaints_visible view lists its columns when it was created, so handlers do not get these
-- two columns through it. That is on purpose.
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS about_role TEXT;
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS about_department TEXT;

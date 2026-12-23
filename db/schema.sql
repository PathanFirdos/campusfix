-- CampusFix database schema (PostgreSQL 16 + pgvector)
-- Matches docs/01_database_design.md

CREATE EXTENSION IF NOT EXISTS vector;

-- People who hold positions (from data/org_chart.csv)
CREATE TABLE org_chart (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    role          TEXT NOT NULL,
    department    TEXT NOT NULL,
    reports_to_id INT REFERENCES org_chart(id)
);

CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    user_type     TEXT NOT NULL CHECK (user_type IN ('student', 'faculty', 'staff')),
    department    TEXT,
    org_id        INT REFERENCES org_chart(id),   -- set for handlers
    access_role   TEXT NOT NULL DEFAULT 'user'
                  CHECK (access_role IN ('user', 'handler', 'admin', 'super_admin')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- From data/categories.csv
CREATE TABLE categories (
    category_code      TEXT PRIMARY KEY,
    description        TEXT NOT NULL,
    complaint_type     TEXT NOT NULL CHECK (complaint_type IN ('problem', 'conduct', 'request')),
    first_handler_role TEXT NOT NULL,
    escalation_1       TEXT,
    escalation_2       TEXT,
    deadline_hours     INT NOT NULL CHECK (deadline_hours > 0),
    anonymous_allowed  BOOLEAN NOT NULL DEFAULT FALSE
);

-- canonical_complaint_id gets its foreign key after complaints exists
CREATE TABLE duplicate_groups (
    id                     SERIAL PRIMARY KEY,
    category_code          TEXT REFERENCES categories(category_code),
    location               TEXT,
    canonical_complaint_id INT,
    affected_count         INT NOT NULL DEFAULT 1,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- No reporter column on purpose. The reporter is in complaint_identity.
CREATE TABLE complaints (
    id                 SERIAL PRIMARY KEY,
    category_code      TEXT REFERENCES categories(category_code),
    text               TEXT NOT NULL,
    language           TEXT,
    department         TEXT,
    location           TEXT,
    about_org_id       INT REFERENCES org_chart(id),   -- person complained about
    about_role         TEXT,                           -- role the reporter named, kept so a retry can use it
    about_department   TEXT,                           -- department of the person complained about
    handler_org_id     INT REFERENCES org_chart(id),   -- current handler
    priority           TEXT CHECK (priority IN ('low', 'medium', 'high')),
    status             TEXT NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'in_progress', 'resolved', 'closed',
                                         'reopened', 'escalation_pending_approval', 'cancelled')),
    escalation_level   INT NOT NULL DEFAULT 0,
    skip_levels        INT NOT NULL DEFAULT 0 CHECK (skip_levels BETWEEN 0 AND 3),
    duplicate_group_id INT REFERENCES duplicate_groups(id),
    is_anonymous       BOOLEAN NOT NULL DEFAULT FALSE,  -- true = name hidden from handlers
    name_revealed_at   TIMESTAMPTZ,
    photo_url          TEXT,
    embedding          vector(384),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_at             TIMESTAMPTZ,
    resolved_at        TIMESTAMPTZ,
    closed_at          TIMESTAMPTZ,
    -- a complaint is never handled by the person it is about
    CONSTRAINT handler_not_accused
        CHECK (handler_org_id IS NULL OR about_org_id IS NULL OR handler_org_id <> about_org_id)
);

ALTER TABLE duplicate_groups
    ADD CONSTRAINT fk_duplicate_canonical
    FOREIGN KEY (canonical_complaint_id) REFERENCES complaints(id);

-- Restricted: who reported each complaint
CREATE TABLE complaint_identity (
    complaint_id INT PRIMARY KEY REFERENCES complaints(id) ON DELETE CASCADE,
    user_id      INT NOT NULL REFERENCES users(id)
);

-- Anonymous two-way messages between handler and reporter
CREATE TABLE complaint_messages (
    id           SERIAL PRIMARY KEY,
    complaint_id INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    sender       TEXT NOT NULL CHECK (sender IN ('handler', 'reporter')),
    body         TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE escalations (
    id             SERIAL PRIMARY KEY,
    complaint_id   INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    from_org_id    INT REFERENCES org_chart(id),
    to_org_id      INT REFERENCES org_chart(id),
    level          INT NOT NULL,
    reason         TEXT NOT NULL,               -- overdue, manual, conflict
    needs_approval BOOLEAN NOT NULL DEFAULT FALSE,
    approved_by    INT REFERENCES users(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE status_history (
    id                 SERIAL PRIMARY KEY,
    complaint_id       INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    status             TEXT NOT NULL,
    changed_by_user_id INT REFERENCES users(id),  -- null = system
    note               TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE handler_conflicts (
    id           SERIAL PRIMARY KEY,
    complaint_id INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    org_id       INT NOT NULL REFERENCES org_chart(id),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
    id           SERIAL PRIMARY KEY,
    user_id      INT REFERENCES users(id),
    action       TEXT NOT NULL,                 -- view_identity, approve_escalation, ...
    complaint_id INT REFERENCES complaints(id) ON DELETE SET NULL,
    reason       TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE faq_documents (
    id          SERIAL PRIMARY KEY,
    title       TEXT NOT NULL,
    source_file TEXT NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX idx_complaints_status_due   ON complaints (status, due_at);
CREATE INDEX idx_complaints_cat_location ON complaints (category_code, location);
CREATE INDEX idx_complaints_handler      ON complaints (handler_org_id);
CREATE INDEX idx_complaints_embedding    ON complaints USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_org_reports_to          ON org_chart (reports_to_id);
CREATE INDEX idx_identity_user           ON complaint_identity (user_id);

-- Second layer of protection for the accused (docs/00_overview_and_rules.md, section 9).
-- Handler and user queries should read this view after running:
--   SET app.org_id = '<the logged-in user's org_id>';   (empty string for normal users)
-- A person never sees a complaint that is about them, or about anyone they report to
-- (so the accused's subordinates cannot read, approve, reject, assign or reveal it either).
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

CREATE VIEW complaints_visible AS
SELECT *
FROM complaints
WHERE about_org_id IS NULL
   OR NOT is_self_or_subordinate(NULLIF(current_setting('app.org_id', true), '')::int, about_org_id);

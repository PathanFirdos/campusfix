# Database design (PostgreSQL)

> Draft. Owner: Firdos. Reviewer: friend. The Spring Boot service reads `org_chart`, `categories`, `complaints` and writes `escalations`, `status_history`.

## Tables

### org_chart (people who hold positions)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| name | text | demo names |
| role | text | e.g. HOD, Warden |
| department | text | CSE, IT, ENTC or institution level |
| reports_to_id | int FK -> org_chart.id | null for the top |

Loaded from `data/org_chart.csv`.

### users
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| name | text | |
| email | text unique | |
| password_hash | text | bcrypt |
| user_type | text | student, faculty, staff |
| department | text | |
| org_id | int FK -> org_chart.id | null for normal students; set for handlers |
| access_role | text | user, handler, admin, super_admin |
| created_at | timestamptz | |

### categories
Same columns as `data/categories.csv`: `category_code` PK, `description`, `complaint_type`, `first_handler_role`, `escalation_1`, `escalation_2`, `deadline_hours`, `anonymous_allowed`.

### complaints
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| category_code | text FK -> categories | |
| text | text | original text |
| language | text | English, Hindi, Marathi |
| department | text | submitter's department |
| location | text | block or room, free text |
| about_org_id | int FK -> org_chart | person complained about, null if none |
| handler_org_id | int FK -> org_chart | current handler |
| priority | text | low, medium, high |
| status | text | see overview |
| escalation_level | int | 0 at start |
| skip_levels | int | 0 default; 1 means the reporter chose to send it one level higher |
| duplicate_group_id | int FK -> duplicate_groups | null if unique |
| is_anonymous | boolean | true = name hidden from handlers. Set to false when the reporter chooses to show their name or reveals it later |
| name_revealed_at | timestamptz | null if never revealed or named from the start |
| photo_url | text | |
| embedding | vector(384) | optional, needs the pgvector extension |
| created_at, due_at, resolved_at, closed_at | timestamptz | |

Note: there is **no reporter column** here on purpose.

### complaint_identity (restricted)
| Column | Type | Notes |
|---|---|---|
| complaint_id | int PK FK -> complaints | |
| user_id | int FK -> users | the reporter |

The reporter's "My complaints" page reads this table. Handler queries never join it when `is_anonymous` is true.

### complaint_messages (anonymous two-way messages)
`id`, `complaint_id`, `sender` (handler or reporter), `body`, `created_at`. Handlers see only `sender = reporter`, never the reporter's name, unless `is_anonymous` is false.

### duplicate_groups
`id`, `category_code`, `location`, `canonical_complaint_id`, `affected_count`, `created_at`.

### escalations
`id`, `complaint_id`, `from_org_id`, `to_org_id`, `level`, `reason` (overdue, manual), `needs_approval` (bool), `approved_by` (user id, null until approved), `created_at`.

### status_history
`id`, `complaint_id`, `status`, `changed_by_user_id` (null for system), `note`, `created_at`.

### audit_log
`id`, `user_id`, `action` (view_identity, approve_escalation, ...), `complaint_id`, `reason`, `created_at`.

### faq_documents
`id`, `title`, `source_file`, `uploaded_at`. (Chunks and embeddings for the FAQ assistant can live in a vector store or a `faq_chunks` table later.)

## Relationships (short)
- complaints -> categories, org_chart (about, handler), duplicate_groups
- complaint_identity -> complaints, users
- escalations, status_history -> complaints
- users -> org_chart (for handlers)

## Rules to enforce in the database
- `complaints.handler_org_id <> complaints.about_org_id` (CHECK constraint).
- Index on `(status, due_at)` for the SLA job.
- Index on `(category_code, location)` for duplicate search.
- Foreign keys on every `*_id` column.

## Protecting the accused's access (see overview section 9)
- Every read of `complaints` for a handler or normal user must add `about_org_id IS DISTINCT FROM <my org_id>`.
- Add a PostgreSQL row level security policy (or a view) with the same condition, as a second layer.
- Aggregate queries for stats hide groups smaller than 5.
- Add table `handler_conflicts` (`id`, `complaint_id`, `org_id`, `created_at`) for conflict declarations.

## Open questions for review
1. Use the pgvector extension for duplicate search, or compute embeddings in Python and compare in memory? (pgvector is cleaner and is a good resume line.)
2. Does the Spring Boot service write straight to the database, or call the Node gateway? (Draft: straight to the database for escalations.)

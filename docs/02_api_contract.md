# API contract

> Version 2 (2026-12-11). This file says what is **built and tested** and what is only **planned**. Every endpoint is marked. Do not change an endpoint or field name without telling the other person. All bodies are JSON. Examples use fake data.

## Read this first: what changed from the first draft
The first draft was written before the gateway existed. These things are different in the real code. The student screens (friend) and the dashboard (Firdos) must use the real names below.

1. **There is no `/api` prefix.** The real paths are `/auth/login`, `/complaints`, `/handler/...`, `/admin/...`, `/public/stats`.
2. **Errors are `{"error": "text"}`**, not an object with a `code`.
3. The field is **`is_anonymous`**, not `anonymous`.
4. **`GET /me`** answers `{"user": {"id": 28, "role": "user", "orgId": null}}`.
5. Handler status change is **`PATCH /handler/complaints/:id/status`**.
6. Admin approval is **`POST /admin/escalations/:complaintId/approve`** and **`.../reject`** (the id is the complaint id, not an escalation id). Body: `{"note": "..."}`.
7. Identity reveal is **`POST /admin/complaints/:id/reveal`**.
8. Public numbers are **`GET /public/stats`** (per category only).
9. **A handler never sees the reporter**, also for a named complaint. "Named mode" (handler sees the name) is planned, not built.
10. The reporter's answer to `POST /complaints` has **no `reasoning` and no ids** (privacy: it could name another complaint).

## Services and ports
| Service | Owner | Port | Public? | Status |
|---|---|---|---|---|
| Node.js gateway | Firdos | 3000 | Yes (React calls it) | built |
| FastAPI AI service | Firdos | 8000 | Internal (only the gateway calls it) | built |
| MCP server | Firdos | not fixed here | Internal | built (see section D) |
| PostgreSQL (pgvector) | Firdos | 5432 | Internal | built |
| Spring Boot SLA service | Friend | 8080 | Internal | planned |

All of these start together with `docker compose up -d` (db, ai-service, gateway). Inside Docker the services find each other by name (`db`, `ai-service`), not `localhost`.

## Common rules
- Auth: `Authorization: Bearer <JWT>` on every gateway call except `POST /auth/login` and the health checks and `GET /public/stats`. The token is signed (HS256), lasts 8 hours and cannot be revoked before it expires.
- Error format: `{"error": "Complaint not found"}`.
- Dates: ISO 8601 UTC, e.g. `2026-12-10T09:30:00.000Z`.
- Status codes used: 200 OK, 201 created, 202 accepted (saved, routing pending), 400 bad input, 401 not logged in or bad token, 403 not allowed for this role, 404 not found, 409 wrong state, 429 too many requests, 500 server error.
- **404 is also used when a person may not know that something exists.** A handler who is not assigned to a complaint, and a person who is the subject of a complaint, both get `404 Complaint not found`, the same answer as for a complaint that does not exist.
- Rate limits: login allows 10 **failed** attempts per IP in 15 minutes, then 429 (successful logins are not counted). `GET /public/stats` allows 60 requests per minute per IP. The counters are in memory and reset when the gateway restarts.

## Who sees what (the privacy design in one table)
| Role (`access_role`) | Who | Can do |
|---|---|---|
| none (not logged in) | anyone | health checks, `GET /public/stats` (numbers of 5 or more only) |
| `user` | students, faculty and staff who report | submit complaints, see their own list, confirm or reject a fix |
| `handler` | people in the org chart (for example IT Head) | list and work on complaints assigned to them |
| `admin` | Registrar, Admin Officer | everything a handler does, plus approve or reject escalations to Principal or Director |
| `super_admin` | Principal | everything an admin does, plus open a reporter's identity with a reason (written to `audit_log`) |

| Information | Reporter | Handler | Accused person | Admin | Super admin |
|---|---|---|---|---|---|
| Own complaint, handler **role**, deadline | yes | n/a | n/a | n/a | n/a |
| Complaint text | own only | assigned only | **no (404)** | assigned or waiting for approval | assigned or waiting for approval |
| Who reported it | n/a | **never** | never | never | only through `reveal` (reason + audit log) |
| Handler id, accused id, other complaint ids | **never** | n/a | n/a | n/a | n/a |

Limits: a reporter can never be fully hidden (writing style, small groups). Serious cases also go to the official college committee.

---

## A. Gateway (Node.js), used by React

### Health
**GET /health** -> `{"status": "ok"}` (built)
**GET /health/db** -> `{"status": "ok", "org_chart_rows": 27}` or 503 `{"error": "Database not available"}` (built)

### Auth
**POST /auth/login** (built)
```json
{"email": "s1.cse@demo.edu", "password": "Demo@1234"}
```
200 -> `{"token": "<jwt>", "user": {"id": 28, "name": "Demo Student CSE 1", "user_type": "student", "department": "CSE", "access_role": "user"}}`
401 -> `{"error": "Invalid email or password"}` (same message for a wrong email and a wrong password). 400 if email or password is missing. 429 after 10 failed tries.

**GET /me** (built) -> `{"user": {"id": 28, "role": "user", "orgId": null}}`

**POST /auth/register** (planned, not built). Users come from the seed script for now.

### Complaints (reporter)
**POST /complaints** (built, needs login)
```json
{
  "text": "Library Wi-Fi in Block B is down, cannot connect",
  "language": "English",
  "department": "CSE",
  "location": "Block B library",
  "about_role": null,
  "skip_levels": 0,
  "category_code": null,
  "is_anonymous": false
}
```
Only `text` is required (10 to 2000 characters). `language` defaults to English. `department` defaults to the reporter's department. `skip_levels` is a whole number from 0 to 3 (1 sends it one level above the normal handler). `about_role` and `category_code` are optional hints; if `category_code` is given the AI classifier is skipped and the priority becomes `low`.

The gateway saves the complaint, the reporter's identity and a history row in one transaction, then asks the AI service, then saves the result and the deadline.

201 ->
```json
{
  "complaint_id": 17,
  "status": "open",
  "category_code": "FAC_WIFI",
  "handler_role": "IT Head",
  "priority": "medium",
  "due_at": "2026-12-12T05:47:00.316Z",
  "affected_count": 5,
  "needs_clarification": false,
  "clarification_question": null
}
```
202 (the AI service did not answer; the complaint is saved and a background job routes it within about 2 to 3 minutes) ->
```json
{"complaint_id": 16, "status": "open", "routing": "pending", "message": "Your complaint is saved. It will be routed shortly."}
```
400 -> `text must be at least 10 characters` or `skip_levels must be a whole number from 0 to 3`.

**GET /complaints/mine** (built) -> the logged-in user's complaints, newest first, at most 50:
```json
{"complaints": [{"id": 17, "category_code": "FAC_WIFI", "status": "open", "priority": "medium", "created_at": "...", "due_at": "...", "is_anonymous": false, "handler_role": "IT Head"}]}
```

**POST /complaints/:id/confirm** (built, only the person who reported it)
```json
{"fixed": true, "note": "Water is back"}
```
`fixed: true` -> status `closed`. `fixed: false` -> status `reopened`. 200 -> `{"complaint_id": 13, "status": "closed"}`.
404 if it is not your complaint. 409 `Only a resolved complaint can be confirmed (this one is open)` if it is not `resolved`. The history row does not store the reporter.

Planned, not built: `POST /uploads` (photo), `POST /complaints/:id/clarify`, `GET /complaints/:id` (details), `POST /complaints/:id/reveal-name`, anonymous two-way messages (`GET` and `POST /complaints/:id/messages`), `POST /complaints/check-privacy`, `share_email`, `photo_url`.

### Handler (roles `handler`, `admin`, `super_admin`)
**GET /handler/complaints?status=open** (built)
`status` is optional: `open`, `in_progress`, `resolved`, `closed`, `reopened` or `escalation_pending_approval`; anything else is 400 `unknown status`. Returns complaints assigned to the logged-in person, high priority first, then earliest deadline, at most 50. Complaints about the logged-in person are hidden (database view `complaints_visible`). There is never a reporter field.
```json
{"complaints": [{"id": 14, "category_code": "FAC_WIFI", "text": "...", "language": "English", "department": "CSE", "location": "Block B library", "priority": "medium", "status": "open", "escalation_level": 0, "is_anonymous": true, "created_at": "...", "due_at": "...", "affected_count": 6}]}
```

**PATCH /handler/complaints/:id/status** (built)
```json
{"status": "in_progress", "note": "Plumber called"}
```
Allowed: `in_progress` (from `open` or `reopened`) and `resolved` (from `in_progress`). A handler cannot close a complaint; only the reporter's confirmation closes it. 200 -> `{"complaint_id": 13, "status": "in_progress"}`. 404 if it is not assigned to you, 409 `Cannot move from in_progress to in_progress` if the move is not allowed. The history row stores the handler's id.

Planned, not built: `POST /complaints/:id/conflict` (handler declares a conflict; moves the complaint one level up), `POST /complaints/:id/split-from-group` (handler splits a wrongly merged duplicate group).

### Admin (roles `admin`, `super_admin`)
**GET /admin/escalations/pending** (built) -> complaints waiting for approval to go to Principal or Director (complaints about the caller are hidden):
```json
{"pending": [{"complaint_id": 15, "level": 1, "reason": "overdue", "created_at": "...", "from_role": "IT Head", "to_role": "Principal", "category_code": "FAC_WIFI", "priority": "medium", "text": "..."}]}
```

**POST /admin/escalations/:complaintId/approve** (built) body `{"note": "Overdue, send to the Principal"}` (note optional)
The target becomes the handler and the status goes back to what it was before. 200 -> `{"complaint_id": 15, "decision": "approved", "status": "reopened"}`.

**POST /admin/escalations/:complaintId/reject** (built) body `{"note": "Not overdue yet, handler is working on it"}` (note required, at least 10 characters)
The handler stays, the status goes back and `escalation_level` goes down by 1. 200 -> `{"complaint_id": 14, "decision": "rejected", "status": "open"}`.
Both: 404 if not found or about the caller, 409 `This complaint is not waiting for approval`. Both write `status_history` and `audit_log`. A rejection is stored only in those two (the `escalations` table has no rejected column).

**POST /admin/complaints/:id/reveal** (built, `super_admin` only)
```json
{"reason": "Threat reported, police asked for the name"}
```
The reason must have at least 20 characters (400 otherwise). The reveal and the `audit_log` row are written in one transaction. 200 ->
```json
{"complaint_id": 14, "reporter": {"id": 28, "name": "Demo Student CSE 1", "email": "s1.cse@demo.edu", "user_type": "student", "department": "CSE"}}
```
403 for any other role. 404 if the complaint does not exist or is about the caller (the Principal cannot open a complaint about the Principal).

### Stats and reports
**GET /public/stats** (built, no login)
Public numbers. A category is listed only if it has at least 5 complaints. There is no grand total (total minus the listed rows would reveal the hidden sum).
```json
{"minimum_shown": 5, "categories": [{"category_code": "FAC_WIFI", "total": 6, "resolved": "<5"}], "other_categories": null}
```
`resolved` is a number only when it is 5 or more, otherwise the text `"<5"`. `other_categories` is the sum of the hidden categories if that sum is at least 5, otherwise `null`. Per department and average days are planned, not built.

**GET /reports/weekly** (planned; the weekly report is made by the SLA service)

### FAQ (planned)
**POST /faq/ask** `{"question": "What CGPA is needed for placements?"}`
Planned answer: `{"answer": "...", "sources": [{"file": "01_eligibility_rules.md"}], "confident": true}`. If no document answers it: `confident: false` and the answer says to contact the Placement Coordinator.

### Background job (no endpoint)
Every 60 seconds the gateway looks for complaints that were saved but never routed (no category and no handler, older than 2 minutes and younger than 7 days) and routes them through the AI service. Limit: the retry uses only the saved text, language, department, location and `skip_levels`; the `about_role` and `category_code` hints from the original request are not stored.

---

## B. AI service (FastAPI), called only by the gateway

**GET /health** -> `{"status": "ok"}` (built)
**GET /health/db** -> `{"status": "ok", "org_chart_rows": 27}` or 503 (built)

**POST /route** (built)
```json
{
  "complaint_id": 17,
  "text": "Library Wi-Fi in Block B is down, cannot connect",
  "language": "English",
  "department": "CSE",
  "submitter_org_id": null,
  "location": "Block B library",
  "about_role": null,
  "skip_levels": 0,
  "category_code": null
}
```
`text` needs at least 3 characters. `skip_levels` is 0 to 3. If `complaint_id` is given the duplicate check runs (and saves the embedding); without it the duplicate check is skipped. If `category_code` is given the classifier is skipped.
200 ->
```json
{
  "category_code": "FAC_WIFI",
  "handler_org_id": 8,
  "handler_role": "IT Head",
  "about_org_id": null,
  "priority": "medium",
  "duplicate_of": 16,
  "duplicate_group_id": 7,
  "affected_count": 6,
  "needs_clarification": false,
  "clarification_question": null,
  "reasoning": "Wi-Fi fault. No person named. First handler for FAC_WIFI: IT Head. Same issue as complaint 16 (similarity 0.89); now 6 affected.",
  "trace": ["load_data: 27 people in the org chart, 13 categories", "classify: category FAC_WIFI, about nobody, priority medium", "route: handler is IT Head", "check_duplicates: same issue as complaint 16", "respond: answer prepared"]
}
```
503 if the database is not available. **This answer contains ids and the reasoning. The gateway must not pass `handler_org_id`, `about_org_id`, `duplicate_of`, `duplicate_group_id` or `reasoning` to the reporter.**

**POST /faq/ask** and **POST /privacy-check** (planned).

---

## C. SLA service (Spring Boot, friend) (planned, not built)

**GET /health** -> `{"status": "UP"}`
**POST /sla/check** (also on a schedule every 15 minutes) -> `{"checked": 30, "escalated": [101, 105], "pending_approval": [105]}`
**GET /sla/overdue** -> `{"items": [{"complaint_id": 101, "due_at": "...", "hours_overdue": 5}]}`
**POST /sla/report/weekly** -> `{"report_id": 3, "period": "2026-W49"}`

Escalation logic: current handler -> `reports_to_id`; skip `about_org_id`; if the new handler is Principal or Director set `needs_approval = true` and the status `escalation_pending_approval` (the same way the MCP tool `escalate_complaint` does it; the gateway admin endpoints then approve or reject).

---

## D. MCP server tools (built)

The server has four tools. **The LangGraph agent does not call them.** The server has no user permission checks: only a trusted caller may reach it, and the gateway enforces permissions.

| Tool | Input | Output |
|---|---|---|
| `find_handler` | `category_code`, `department`, `about_role` (optional), `submitter_org_id` (optional) | the handler (org id, role, name) and the accused id if a role was given |
| `search_similar_complaints` | `text`, `location` (optional), `category_code` (optional), `limit` | similar open complaints with similarity; read only, never changes data |
| `get_complaint_status` | `complaint_id` | status, handler role, deadline, escalation level; never shows the reporter or the accused |
| `escalate_complaint` | `complaint_id`, `reason` (`overdue`, `manual` or `conflict`) | `{"escalated": true, "new_level": 2, "new_handler": {...}, "waiting_for_admin_approval": false}` or `{"escalated": false, "error": "..."}` |

`escalate_complaint` moves the complaint one level up and skips the accused. When the target is Principal or Director it sets the status `escalation_pending_approval`, keeps the old handler and waits for an admin (`needs_approval = true` in `escalations`). A complaint already waiting, resolved or closed is refused.

---

## Changes log
| Date | Change | By |
|---|---|---|
| 2026-12-11 | Version 2: paths, errors and fields now match the built gateway; every endpoint marked built or planned; added role tables, rate limits, retry job, public stats, reveal, approve and reject, `trace` and `affected_count` in `/route`, `skip_levels` and `category_code` in `/route` | Firdos |

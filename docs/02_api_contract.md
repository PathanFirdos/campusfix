# API contract

> Draft. Do not change an endpoint or field name without telling the other person. All bodies are JSON. Examples use fake data.

## Services and ports
| Service | Owner | Port | Public? |
|---|---|---|---|
| Node.js gateway | Firdos | 3000 | Yes (React calls it) |
| FastAPI AI service | Firdos | 8000 | Internal |
| Spring Boot SLA service | Friend | 8080 | Internal |
| MCP server | Firdos | 8001 | Internal (used by the agent) |
| PostgreSQL | Firdos | 5432 | Internal |

## Common rules
- Auth: `Authorization: Bearer <JWT>` on every gateway call except register and login.
- Error format: `{"error": {"code": "NOT_FOUND", "message": "Complaint 12 not found"}}`
- Dates: ISO 8601 UTC, e.g. `2026-12-10T09:30:00Z`.
- Status codes: 200 OK, 201 created, 400 bad input, 401 not logged in, 403 not allowed, 404 not found.

---

## A. Gateway (Node.js), used by React

### Auth
**POST /api/auth/register**
```json
{"name": "Demo Student", "email": "s1@demo.edu", "password": "Passw0rd!", "user_type": "student", "department": "CSE"}
```
201 -> `{"id": 41, "name": "Demo Student", "user_type": "student"}`

**POST /api/auth/login**
```json
{"email": "s1@demo.edu", "password": "Passw0rd!"}
```
200 -> `{"token": "<jwt>", "user": {"id": 41, "name": "Demo Student", "user_type": "student", "access_role": "user", "department": "CSE"}}`

**GET /api/me** -> the same `user` object.

### Complaints
**POST /api/uploads** (multipart, field `photo`) -> `{"photo_url": "/uploads/abc123.jpg"}`

**POST /api/complaints**
```json
{
  "text": "No water in the second floor washroom of Block A",
  "location": "Block A, 2nd floor",
  "about_role": null,
  "anonymous": false,
  "share_email": false,
  "skip_levels": 0,
  "photo_url": "/uploads/abc123.jpg"
}
```
`anonymous: false` means the reporter shows their name to the handler. `share_email` (optional, default false) also shows their email. `skip_levels` is optional (default 0). Use 1 to send the complaint one level above the normal handler.

The gateway saves the complaint, calls the AI service `/route`, saves the result, then answers:
201 ->
```json
{
  "id": 101,
  "status": "open",
  "category_code": "FAC_WATER",
  "handler_role": "Maintenance Supervisor",
  "priority": "high",
  "duplicate_group_id": 7,
  "affected_count": 12,
  "due_at": "2026-12-07T09:30:00Z",
  "needs_clarification": false,
  "clarification_question": null
}
```
If the AI service is unclear: `needs_clarification: true` with a `clarification_question`, and the complaint stays `open` with category `OTHER` until the user answers via **POST /api/complaints/{id}/clarify** `{"answer": "..."}`.

**GET /api/complaints/mine** -> `{"items": [ {id, text, category_code, status, due_at, created_at} ]}`

**GET /api/complaints/{id}** -> complaint details plus `history` (status_history). For an anonymous complaint there is no `reporter` field. For a named complaint (`is_anonymous: false`) the handler sees `"reporter": {"name": "Demo Student", "department": "CSE", "user_type": "student"}`. If the logged-in user is the person the complaint is about, the answer is **404 NOT_FOUND**, the same as for a complaint that does not exist.

**POST /api/complaints/{id}/reveal-name** (reporter only) -> `{"is_anonymous": false, "name_revealed_at": "2026-12-08T10:00:00Z"}`. One way: it cannot be undone.

**GET /api/complaints/{id}/messages** and **POST /api/complaints/{id}/messages** `{"body": "It was the CSE lab on Monday"}` -> anonymous two-way messages between the handler and the reporter. Handlers never see the reporter's name through this, unless the complaint is named.

**POST /api/complaints/{id}/confirm**
```json
{"fixed": true, "note": "Water is back"}
```
`fixed: true` -> status `closed`. `fixed: false` -> status `reopened`.

**POST /api/complaints/check-privacy**
```json
{"text": "On 3 Dec my timetable was changed and only two of us were in the meeting"}
```
200 -> `{"risk": "high", "warnings": ["Contains a specific date", "Mentions a small group"], "suggestion": "Remove the date and describe the issue in general terms."}`
The gateway calls the AI service `POST /privacy-check`. The reporter decides whether to change the text.

### Handler
**POST /api/complaints/{id}/conflict** `{"note": "I know the person"}` -> the complaint moves one level up and is logged.

**GET /api/handler/complaints?status=open&page=1** -> list assigned to the logged-in handler.

**PATCH /api/complaints/{id}/status**
```json
{"status": "in_progress", "note": "Plumber called"}
```
Allowed handler values: `in_progress`, `resolved`.

### Admin
**GET /api/admin/approvals** -> escalations waiting for approval.
**POST /api/admin/escalations/{id}/approve** `{"approve": true, "note": "ok"}`
**POST /api/admin/complaints/{id}/identity** (super_admin only) `{"reason": "Threat reported"}` -> `{"user_id": 41, "name": "..."}`. Always writes `audit_log`.

### Stats and reports
**GET /api/stats/public** -> counts and average days per department and category (no names). Any count below 5 is returned as `"<5"`.
**GET /api/reports/weekly** -> latest weekly report (generated by the SLA service).

### FAQ
**POST /api/faq/ask** `{"question": "What CGPA is needed for placements?"}`
200 -> `{"answer": "...", "sources": [{"file": "01_eligibility_rules.md"}], "confident": true}`
If nothing in the documents answers it: `confident: false` and the answer says to contact the Placement Coordinator.

---

## B. AI service (FastAPI), called by the gateway

**GET /health** -> `{"status": "ok"}`

**POST /route**
```json
{
  "complaint_id": 101,
  "text": "No water in the second floor washroom of Block A",
  "language": "English",
  "department": "CSE",
  "submitter_org_id": null,
  "location": "Block A, 2nd floor",
  "about_role": null
}
```
200 ->
```json
{
  "category_code": "FAC_WATER",
  "handler_org_id": 7,
  "handler_role": "Maintenance Supervisor",
  "about_org_id": null,
  "priority": "high",
  "duplicate_of": 88,
  "duplicate_group_id": 7,
  "needs_clarification": false,
  "clarification_question": null,
  "reasoning": "Water supply fault. No person named. First handler for FAC_WATER."
}
```

**POST /faq/ask** -> same body and response as the gateway FAQ endpoint.

**POST /privacy-check** -> `{"text": "..."}` returns `{"risk": "low|medium|high", "warnings": [], "suggestion": "..."}`.

---

## C. SLA service (Spring Boot)

**GET /health** -> `{"status": "UP"}`
**POST /sla/check** (also runs on a schedule every 15 minutes) -> `{"checked": 30, "escalated": [101, 105], "pending_approval": [105]}`
**GET /sla/overdue** -> `{"items": [{"complaint_id": 101, "due_at": "...", "hours_overdue": 5}]}`
**POST /sla/report/weekly** -> creates the weekly report and returns `{"report_id": 3, "period": "2026-W49"}`

Escalation logic: current handler -> `reports_to_id`; skip `about_org_id`; if the new handler is Principal or Director level set `needs_approval = true`.

---

## D. MCP server tools (used by the LangGraph agent)

| Tool | Input | Output |
|---|---|---|
| `find_handler` | `category_code`, `department`, `about_role` (optional), `submitter_org_id` (optional) | `{org_id, role, name, about_org_id}` |
| `search_similar_complaints` | `text`, `location` (optional), `category_code` (optional), `limit` | `[{complaint_id, similarity, duplicate_group_id}]` |
| `get_complaint_status` | `complaint_id` | `{status, handler_role, due_at, escalation_level}` |
| `escalate_complaint` | `complaint_id`, `reason` | `{escalation_id, needs_approval}` (proposes; top levels need approval) |

---

## Changes log
| Date | Change | By |
|---|---|---|

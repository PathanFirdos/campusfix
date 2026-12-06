# CampusFix: overview, roles and rules

> Draft for review by both team members. Change anything here only after telling the other person. Demo project, fake data only.

## 1. What we are building
A website where students, faculty and staff report college problems in one place. AI routes each complaint to the right handler, groups duplicates, sets a deadline, and escalates to a senior if nobody acts. The reporter confirms the fix before the complaint closes.

## 2. User roles
| Role | Who | Can do |
|---|---|---|
| student | Students | Report, see own complaints, confirm fix, ask placement FAQ |
| faculty | Teachers | Report (including about their HOD), see own complaints |
| staff | Non-teaching staff | Report (including about their superior), see own complaints |
| handler | Any person in the org chart who receives complaints | See assigned complaints, update status |
| admin | Registrar / admin officer | Approve top-level escalations, see reports |
| super_admin | Principal level | See reporter identity of an anonymous complaint, only with a written reason (logged) |

A handler is a normal user who is linked to a person in `org_chart`.

## 3. Complaint categories
See `data/categories.csv` (13 categories). Types: `problem` (broken thing), `conduct` (about a person), `request` (ID card, placement help).

## 4. The routing rule (most important)
1. Find the category (AI plus rules).
2. If the complaint is about a person (`about_role` is set), find that person in `org_chart` (same department when the role is department based). The handler is **that person's manager** (`reports_to_id`).
3. If no person is named, the handler is the category's `first_handler_role`. For department based roles (Lab In-charge, HOD, Class Teacher), use the submitter's department.
4. **Never** route to the person the complaint is about.
5. **Never** route to the submitter. If the chosen handler is the submitter, go one level up.
6. If the text is unclear (category OTHER or low confidence), ask the user one clarifying question before routing.

## 5. Escalation rule
- Each complaint has a deadline: `due_at = created_at + deadline_hours` from its category.
- When overdue, the SLA service moves the complaint **one level up** the org chart, again skipping the person the complaint is about.
- Moving up to Principal or Director level needs **human approval** (admin) before it is sent. Status becomes `escalation_pending_approval`.
- Every move is saved in `escalations` and `status_history`.

## 6. Status values
`open` -> `in_progress` -> `resolved` (handler says fixed) -> `closed` (reporter confirms).
Other values: `reopened` (reporter says not fixed), `escalation_pending_approval`.

## 7. Priority
`high`: safety risk, bribery, harassment, no water or no power for many people. `medium`: normal fault or conduct issue. `low`: small inconvenience or simple question.

## 8. Privacy rules
- Reporter identity is stored in a **separate table** (`complaint_identity`).
- Handlers never see identity when `is_anonymous` is true.
- Only `super_admin` can read the identity, with a reason, and every read is written to `audit_log`.
- Public stats show counts and average times per department only. Never names.
- Photos are deleted after the complaint is closed (30 days maximum).
- Demo data only until the college approves.

## 9. Protecting the reporter from the person complained about (conflict of interest)

Example: a faculty member complains about the HOD. The HOD must never see it, and must not be able to work out who complained.

### Who can see a complaint
| Person | Can see it? |
|---|---|
| The person complained about | **Never**, in any screen, list, count, email or notification |
| The reporter | Yes (own complaints) |
| The current handler (for example the Dean, for an HOD complaint) | Yes, without the reporter's name if anonymous |
| Senior authorities it is escalated to | Yes, still skipping the accused |
| Everyone else | No |

### Rules
1. **Hard block in the database and the API.** A user whose `org_id` equals `about_org_id` gets "not found" for that complaint. This is checked in the gateway on every read and enforced again with a database rule, so a bug in one place does not leak it.
2. **No traces for the accused.** Notifications, emails, weekly reports and status pages never include complaints about the person. Department counts hide small numbers: a number below 5 is shown as "fewer than 5", so nobody can guess "1 complaint about our HOD".
3. **Skip-level option.** If the reporter does not trust the next person up (for example the Dean is a close friend of the HOD), they can choose `skip_levels = 1` to send it one level higher. The default is 0.
4. **Handler conflict declaration.** A handler can press "I have a conflict" and the complaint moves one level up. It is logged.
5. **Privacy check before submitting.** The AI service warns when the text can identify the reporter (a specific date, "my timetable", names of the two people in the room) and suggests a safer wording. The reporter decides whether to change it.
6. **Anonymous by default** for conduct complaints about a person.
7. **Identity access is rare and logged.** Only `super_admin` can open the reporter's identity, with a written reason. Every access goes into `audit_log`.
8. **No retaliation by design.** The accused is never told who complained, and the system never sends them the text.

### Honest limits (write these in the README)
- Software cannot fully hide a reporter. In a small department, the content of the complaint can identify the person. The privacy check reduces this, but it is not a guarantee.
- Serious cases (sexual harassment, discrimination, threats) must also go to the official college committee or grievance cell. CampusFix is a first channel, not a replacement for legal or official processes.
- Before any real use, the college must approve who the `super_admin` is and when identity may be opened.

## 10. Named complaints: the reporter chooses to show their name

Some people want to give their name, because it makes the complaint more serious and lets the handler contact them. This is fully supported.

### Two modes
| Mode | What the handler sees | Can the reporter change it? |
|---|---|---|
| **Anonymous** | Complaint text only. No name. | Yes, the reporter can **reveal the name later** (one way: once shown, it cannot be hidden again) |
| **Named** | Name, department and user type (student, faculty, staff) | Not needed |

### Rules
1. The reporter picks the mode on the form. The default is **named** for ordinary problems (Wi-Fi, water, ID card, placement) and **anonymous** for conduct complaints about a person. `anonymous_allowed` in `categories.csv` says where anonymous is allowed. The reporter can always choose to show their name.
2. A named complaint shows the name only to the **current handler and the senior authorities it is escalated to**. It is never shown to the person complained about, never on public pages, and never in reports.
3. The name is shown in the handler's screen and the status history. Contact details (email) are shown only if the reporter agrees on the form.
4. **Anonymous two-way messages:** a handler can ask an anonymous reporter a question ("Which lab? Which time?"). The reporter answers inside CampusFix, and the handler still sees no name. The reporter can then choose to reveal the name if they want.
5. Revealing or showing a name is recorded in `status_history` with the time.
6. Even for a named complaint, the privacy checks in section 9 still apply. The accused never sees the complaint.

"""The routing rule: who should handle a complaint?

Pure Python, no database and no LLM, so it is fast to test.
Rules (docs/00_overview_and_rules.md, section 4):
  1. If the complaint is about a person, the handler is THAT PERSON'S MANAGER.
     The person is looked up in the department the reporter names (about_department),
     else in the reporter's own department.
  2. If no person is named, the handler is the category's first_handler_role.
  3. Never route to the person the complaint is about.
  4. Never route to the person who submitted it (go one level up instead).
  5. skip_levels lets the reporter send it higher than normal.
"""
from dataclasses import dataclass

MAX_STEPS = 20  # safety limit so a broken org chart can never loop forever

# These roles exist once per department (CSE, IT, ENTC). For them the department must match:
# an ENTC student who names a "Class Teacher" must never get the CSE Class Teacher.
# Every other role has one person (or one service department), so the department does not matter.
DEPARTMENT_ROLES = frozenset({"HOD", "Lab In-charge", "Class Teacher", "Faculty", "Lab Assistant"})


@dataclass
class RoutingResult:
    handler: dict | None
    about: dict | None
    needs_clarification: bool
    reason: str


def find_person(org: list[dict], role: str, department: str | None = None) -> dict | None:
    """First person with this role.

    Department roles (HOD, Faculty, ...) must match the department. If nobody does, or the
    department is unknown and the people would have different managers, the answer is None
    (the caller then asks for clarification instead of guessing).
    Other roles prefer the same department, else anybody.
    """
    matches = [p for p in org if p["role"] == role]
    if not matches:
        return None
    if role in DEPARTMENT_ROLES:
        if department:
            same_department = [p for p in matches if p["department"] == department]
            return same_department[0] if same_department else None
        managers = {p.get("reports_to_id") for p in matches}
        return matches[0] if len(managers) == 1 else None
    if department:
        same_department = [p for p in matches if p["department"] == department]
        if same_department:
            return same_department[0]
    return matches[0]


def manager_of(by_id: dict[int, dict], person: dict) -> dict | None:
    manager_id = person.get("reports_to_id")
    return by_id.get(manager_id) if manager_id else None


def resolve_handler(
    org: list[dict],
    categories: dict[str, dict],
    category_code: str,
    department: str | None = None,
    about_role: str | None = None,
    submitter_org_id: int | None = None,
    skip_levels: int = 0,
    about_department: str | None = None,
) -> RoutingResult:
    by_id = {p["id"]: p for p in org}
    # Where is the person (or the problem)? The department the reporter names, else the reporter's own.
    target_department = about_department or department

    category = categories.get(category_code)
    if category is None:
        return RoutingResult(None, None, True, f"Unknown category '{category_code}'.")

    about = None
    if about_role:
        about = find_person(org, about_role, target_department)
        if about is None:
            where = f" in the {target_department} department" if target_department else ""
            return RoutingResult(None, None, True,
                                 f"Could not find '{about_role}'{where} in the org chart.")
        handler = manager_of(by_id, about)
        reason = f"Complaint is about {about['role']} ({about['department']}), so it goes to their manager."
    else:
        role = category["first_handler_role"]
        handler = find_person(org, role, target_department)
        if handler is None:
            return RoutingResult(None, None, True,
                                 f"No person with role '{role}' found. This category needs to know who the complaint is about.")
        reason = f"No person named, so first handler for {category_code}: {handler['role']}."

    def blocked(person: dict) -> bool:
        is_accused = about is not None and person["id"] == about["id"]
        is_submitter = submitter_org_id is not None and person["id"] == submitter_org_id
        return is_accused or is_submitter

    def move_up(person: dict | None) -> dict | None:
        """One level up, then keep going while the person is not allowed to handle it."""
        steps = 0
        person = manager_of(by_id, person) if person else None
        while person is not None and blocked(person) and steps < MAX_STEPS:
            person = manager_of(by_id, person)
            steps += 1
        return person

    # rules 3 and 4
    steps = 0
    while handler is not None and blocked(handler) and steps < MAX_STEPS:
        handler = manager_of(by_id, handler)
        steps += 1
        reason += " Moved up because the handler was the accused or the submitter."

    # rule 5
    for _ in range(max(skip_levels, 0)):
        handler = move_up(handler)
        reason += " Sent one level higher at the reporter's request."

    if handler is None:
        return RoutingResult(None, about, True, reason + " There is nobody above to receive it.")
    return RoutingResult(handler, about, False, reason)

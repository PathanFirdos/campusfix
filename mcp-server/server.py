"""CampusFix MCP server.

MCP (Model Context Protocol) is a standard way to give an AI agent a set of
tools. Each tool has a name, a description and typed inputs, so any MCP
client can discover and call it without custom code.

Four tools:
  find_handler               who should handle a complaint? (org-chart rule)
  search_similar_complaints  read-only duplicate search
  get_complaint_status       safe status view, no reporter identity
  escalate_complaint         move a complaint one level up the org chart

The business rules stay in plain Python (routing.py, dup_store.py).
The LLM only calls tools; it never decides who gets a complaint.

Run from C:\\projects\\campusfix:  python mcp-server\\server.py
"""
import sys
from pathlib import Path

# Reuse the code in ai-service instead of copying it.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "ai-service"))

from mcp.server.fastmcp import FastMCP  # noqa: E402

from app import db, dup_store, embeddings  # noqa: E402
from app.routing import resolve_handler  # noqa: E402

mcp = FastMCP("campusfix")

# Escalating to these roles needs admin approval (project rule).
NEEDS_APPROVAL_ROLES = {"Principal", "Director"}
ALLOWED_REASONS = {"overdue", "manual", "conflict"}
MAX_CLIMB = 20  # safety limit so a broken org chart cannot loop forever


def _person(p: dict | None) -> dict | None:
    """Only the fields a tool may show. No names, no emails."""
    if not p:
        return None
    return {"id": p["id"], "role": p["role"], "department": p.get("department")}


def _iso(value):
    return value.isoformat() if value is not None else None


@mcp.tool()
def find_handler(
    category_code: str,
    department: str | None = None,
    about_role: str | None = None,
    submitter_org_id: int | None = None,
    skip_levels: int = 0,
) -> dict:
    """Find who should handle a complaint, using the org-chart rule.

    If the complaint is about a person (about_role), it goes to that
    person's manager. Otherwise it goes to the category's first handler.
    skip_levels (0 to 3) sends it higher.
    """
    result = resolve_handler(
        db.load_org(),
        db.load_categories(),
        category_code,
        department=department,
        about_role=about_role,
        submitter_org_id=submitter_org_id,
        skip_levels=skip_levels,
    )
    return {
        "handler": _person(result.handler),
        "needs_clarification": result.needs_clarification,
        "reason": result.reason,
    }


@mcp.tool()
def search_similar_complaints(text: str, category_code: str, limit: int = 5) -> list[dict]:
    """Find existing complaints in the same category with similar text.

    Read-only: it does not save anything and does not join any group.
    """
    limit = max(1, min(limit, 10))
    vector = embeddings.get_embedder().embed([text])[0]
    rows = dup_store.find_similar(vector, category_code, exclude_id=-1, limit=limit)
    return [
        {
            "complaint_id": r["id"],
            "similarity": round(float(r["similarity"]), 3),
            "text": r["text"],
            "location": r.get("location"),
        }
        for r in rows
    ]


@mcp.tool()
def get_complaint_status(complaint_id: int) -> dict:
    """Show the status of a complaint. Never shows who reported it or who
    it is about."""
    with db.get_cursor() as cur:
        cur.execute(
            """
            SELECT c.id, c.category_code, c.status, c.priority,
                   c.escalation_level, c.due_at, c.created_at,
                   c.duplicate_group_id, c.handler_org_id,
                   o.role AS handler_role
            FROM complaints c
            LEFT JOIN org_chart o ON o.id = c.handler_org_id
            WHERE c.id = %s
            """,
            (complaint_id,),
        )
        row = cur.fetchone()
        if row is None:
            return {"found": False}

        affected = None
        if row["duplicate_group_id"] is not None:
            cur.execute(
                "SELECT count(*) AS n FROM complaints WHERE duplicate_group_id = %s",
                (row["duplicate_group_id"],),
            )
            affected = cur.fetchone()["n"]

    return {
        "found": True,
        "complaint_id": row["id"],
        "category_code": row["category_code"],
        "status": row["status"],
        "priority": row["priority"],
        "escalation_level": row["escalation_level"],
        "handler_role": row["handler_role"],
        "due_at": _iso(row["due_at"]),
        "created_at": _iso(row["created_at"]),
        "affected_count": affected,
    }


@mcp.tool()
def escalate_complaint(complaint_id: int, reason: str) -> dict:
    """Move a complaint one level up the org chart.

    reason must be one of: overdue, manual, conflict.
    The new handler is never the person the complaint is about.
    Going to Principal or Director needs admin approval, so the complaint
    waits with status escalation_pending_approval.
    """
    if reason not in ALLOWED_REASONS:
        return {"escalated": False, "error": f"reason must be one of {sorted(ALLOWED_REASONS)}"}

    by_id = {p["id"]: p for p in db.load_org()}

    with db.get_cursor() as cur:
        cur.execute(
            """
            SELECT id, handler_org_id, about_org_id, escalation_level, status
            FROM complaints WHERE id = %s FOR UPDATE
            """,
            (complaint_id,),
        )
        row = cur.fetchone()
        if row is None:
            return {"escalated": False, "error": "complaint not found"}
        if row["status"] in ("resolved", "closed"):
            return {"escalated": False, "error": f"complaint is already {row['status']}"}
        if row["status"] == "escalation_pending_approval":
            return {"escalated": False, "error": "already waiting for admin approval"}

        current = by_id.get(row["handler_org_id"])
        if current is None:
            return {"escalated": False, "error": "complaint has no handler"}

        # Climb one level, skipping the person the complaint is about.
        target = by_id.get(current.get("reports_to_id"))
        steps = 0
        while target is not None and target["id"] == row["about_org_id"] and steps < MAX_CLIMB:
            target = by_id.get(target.get("reports_to_id"))
            steps += 1
        if target is None:
            return {"escalated": False, "error": "nobody higher in the org chart"}

        needs_approval = target["role"] in NEEDS_APPROVAL_ROLES
        new_level = row["escalation_level"] + 1

        cur.execute(
            """
            INSERT INTO escalations
                (complaint_id, from_org_id, to_org_id, level, reason, needs_approval)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (complaint_id, current["id"], target["id"], new_level, reason, needs_approval),
        )
        if needs_approval:
            # Handler stays the same until an admin approves.
            cur.execute(
                "UPDATE complaints SET status = 'escalation_pending_approval', "
                "escalation_level = %s WHERE id = %s",
                (new_level, complaint_id),
            )
            # changed_by_user_id stays empty: the system made this change
            cur.execute(
                "INSERT INTO status_history (complaint_id, status, note) "
                "VALUES (%s, 'escalation_pending_approval', %s)",
                (complaint_id, f"Escalated to {target['role']} ({reason}); waiting for admin approval."),
            )
        else:
            cur.execute(
                "UPDATE complaints SET handler_org_id = %s, escalation_level = %s "
                "WHERE id = %s",
                (target["id"], new_level, complaint_id),
            )

    return {
        "escalated": True,
        "new_level": new_level,
        "new_handler": _person(target) if not needs_approval else None,
        "waiting_for_admin_approval": needs_approval,
    }


if __name__ == "__main__":
    mcp.run()  # stdio transport: an MCP client starts this process and talks to it

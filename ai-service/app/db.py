from contextlib import contextmanager

import psycopg2
import psycopg2.extras

from app.config import DATABASE_URL


@contextmanager
def get_cursor():
    """Open a connection, give a dict cursor, commit on success, always close."""
    conn = psycopg2.connect(DATABASE_URL, connect_timeout=3)
    try:
        with conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                yield cur
    finally:
        conn.close()


def load_org() -> list[dict]:
    """The whole org chart (about 30 rows, so loading it each time is fine for now)."""
    with get_cursor() as cur:
        cur.execute("SELECT id, name, role, department, reports_to_id FROM org_chart ORDER BY id")
        return [dict(r) for r in cur.fetchall()]


def load_categories() -> dict[str, dict]:
    with get_cursor() as cur:
        cur.execute("SELECT category_code, description, complaint_type, first_handler_role, "
                    "deadline_hours, anonymous_allowed FROM categories")
        return {r["category_code"]: dict(r) for r in cur.fetchall()}

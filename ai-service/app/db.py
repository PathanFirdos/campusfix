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


def find_person_by_role(role: str, department: str | None = None):
    """Return the first org chart person with this role (same department if given)."""
    with get_cursor() as cur:
        if department:
            cur.execute(
                "SELECT id, name, role, department FROM org_chart "
                "WHERE role = %s AND department = %s ORDER BY id LIMIT 1",
                (role, department),
            )
            row = cur.fetchone()
            if row:
                return row
        cur.execute(
            "SELECT id, name, role, department FROM org_chart WHERE role = %s ORDER BY id LIMIT 1",
            (role,),
        )
        return cur.fetchone()

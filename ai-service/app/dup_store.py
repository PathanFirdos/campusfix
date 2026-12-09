"""Database part of duplicate detection (pgvector). Needs the database to run."""
from app import db
from app.config import EMBEDDING_DIMENSIONS

CANDIDATE_DAYS = 30  # only compare with complaints from the last 30 days


def vector_literal(embedding: list[float]) -> str:
    if len(embedding) != EMBEDDING_DIMENSIONS:
        raise ValueError(f"Expected {EMBEDDING_DIMENSIONS} numbers, got {len(embedding)}")
    return "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"


def save_embedding(complaint_id: int, embedding: list[float]) -> None:
    with db.get_cursor() as cur:
        cur.execute("UPDATE complaints SET embedding = %s::vector WHERE id = %s",
                    (vector_literal(embedding), complaint_id))


def find_similar(embedding: list[float], category_code: str, exclude_id: int, limit: int = 5) -> list[dict]:
    """Open complaints of the same category, most similar first. similarity is between 0 and 1."""
    vec = vector_literal(embedding)
    with db.get_cursor() as cur:
        cur.execute(
            """
            SELECT id, category_code, duplicate_group_id, text, location,
                   1 - (embedding <=> %s::vector) AS similarity
            FROM complaints
            WHERE category_code = %s
              AND id <> %s
              AND embedding IS NOT NULL
              AND status <> 'closed'
              AND created_at > now() - make_interval(days => %s)
            ORDER BY embedding <=> %s::vector
            LIMIT %s
            """,
            (vec, category_code, exclude_id, CANDIDATE_DAYS, vec, limit),
        )
        return [dict(r) for r in cur.fetchall()]


def attach_to_group(complaint_id: int, match: dict) -> tuple[int, int]:
    """Put the complaint into the match's duplicate group (creating the group if needed).
    Returns (group_id, affected_count)."""
    with db.get_cursor() as cur:
        if match.get("duplicate_group_id"):
            group_id = match["duplicate_group_id"]
            cur.execute("UPDATE duplicate_groups SET affected_count = affected_count + 1 "
                        "WHERE id = %s RETURNING affected_count", (group_id,))
            count = cur.fetchone()["affected_count"]
            cur.execute("UPDATE complaints SET duplicate_group_id = %s WHERE id = %s", (group_id, complaint_id))
        else:
            cur.execute(
                "INSERT INTO duplicate_groups (category_code, location, canonical_complaint_id, affected_count) "
                "VALUES (%s, %s, %s, 2) RETURNING id, affected_count",
                (match["category_code"], match.get("location"), match["id"]),
            )
            row = cur.fetchone()
            group_id, count = row["id"], row["affected_count"]
            cur.execute("UPDATE complaints SET duplicate_group_id = %s WHERE id IN (%s, %s)",
                        (group_id, match["id"], complaint_id))
        return group_id, count

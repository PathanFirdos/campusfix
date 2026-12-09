"""Needs the database (docker compose up -d db). Skipped automatically when it is not running."""
import pytest

from app import db, dup_store


def database_ready() -> bool:
    try:
        with db.get_cursor() as cur:
            cur.execute("SELECT 1 FROM categories WHERE category_code = 'FAC_WIFI'")
            if not cur.fetchone():
                return False
            cur.execute("SELECT 1 FROM information_schema.columns WHERE table_name='complaints' AND column_name='embedding'")
            return cur.fetchone() is not None
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not database_ready(), reason="database not running or not seeded")


def unit_vector(first: float, second: float) -> list[float]:
    norm = (first ** 2 + second ** 2) ** 0.5
    return [first / norm, second / norm] + [0.0] * 382


@pytest.fixture
def three_complaints():
    ids = []
    with db.get_cursor() as cur:
        for text in ["Wi-Fi down in Block B library", "No internet in Block B library", "Library Wi-Fi in Block B not working"]:
            cur.execute("INSERT INTO complaints (category_code, text, location) VALUES ('FAC_WIFI', %s, 'Block B') RETURNING id", (text,))
            ids.append(cur.fetchone()["id"])
    yield ids
    with db.get_cursor() as cur:
        cur.execute("UPDATE complaints SET duplicate_group_id = NULL WHERE id = ANY(%s)", (ids,))
        cur.execute("DELETE FROM duplicate_groups WHERE canonical_complaint_id = ANY(%s)", (ids,))
        cur.execute("DELETE FROM complaints WHERE id = ANY(%s)", (ids,))


def test_save_find_and_group(three_complaints):
    c1, c2, c3 = three_complaints
    dup_store.save_embedding(c1, unit_vector(1.0, 0.0))
    dup_store.save_embedding(c2, unit_vector(1.0, 0.1))
    dup_store.save_embedding(c3, unit_vector(0.0, 1.0))

    found = dup_store.find_similar(unit_vector(1.0, 0.05), "FAC_WIFI", exclude_id=c3)
    ids_found = [f["id"] for f in found if f["id"] in (c1, c2)]
    assert set(ids_found) == {c1, c2}
    assert all(f["similarity"] > 0.99 for f in found if f["id"] in (c1, c2))

    # the unrelated vector must not look similar to the first query
    unrelated = [f for f in found if f["id"] == c3]
    assert not unrelated  # excluded by exclude_id

    group_id, count = dup_store.attach_to_group(c2, {"id": c1, "category_code": "FAC_WIFI",
                                                      "duplicate_group_id": None, "location": "Block B"})
    assert count == 2
    group_id_2, count_2 = dup_store.attach_to_group(c3, {"id": c2, "category_code": "FAC_WIFI",
                                                          "duplicate_group_id": group_id, "location": "Block B"})
    assert group_id_2 == group_id and count_2 == 3


def test_wrong_vector_size_is_rejected():
    with pytest.raises(ValueError):
        dup_store.vector_literal([0.1, 0.2])

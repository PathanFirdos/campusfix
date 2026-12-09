from app.places import extract_places, place_conflicts
from tests.data_loader import load_duplicate_pairs


def test_extracts_block_floor_room_gate_department_and_named_places():
    p = extract_places("No water on the 2nd floor of Block A, room B-302, near Gate number 2, CSE lab, canteen")
    assert p["block"] == {"a"} and p["floor"] == {"2"} and p["room"] == {"b302"}
    assert p["gate"] == {"2"} and p["department"] == {"CSE"} and p["named_place"] == {"canteen"}


def test_second_and_2nd_are_the_same_floor():
    assert place_conflicts("second floor washroom", "2nd floor washroom") == []


def test_different_blocks_conflict():
    assert place_conflicts("Wi-Fi down in Block B library", "Wi-Fi down in Block C library") == ["block"]


def test_no_conflict_when_one_text_has_no_place():
    assert place_conflicts("Computers in the CSE lab are not starting.", "Computers in the computer lab (CSE) will not switch on.") == []


def test_the_word_it_is_not_a_department():
    assert extract_places("it is not working, it was broken")["department"] == set()


def test_place_guard_on_the_30_sample_pairs():
    """Same-issue pairs must never be blocked. The guard catches 6 of the 10 look-alike pairs by itself;
    the other 4 differ in meaning, not in place, so the embedding has to catch them."""
    pairs = load_duplicate_pairs()
    blocked_same = [p["pair_id"] for p in pairs if p["is_duplicate"] and place_conflicts(p["text_a"], p["text_b"])]
    caught = [p["pair_id"] for p in pairs if not p["is_duplicate"] and place_conflicts(p["text_a"], p["text_b"])]
    assert blocked_same == []
    assert caught == [21, 22, 23, 24, 25, 27]


def test_place_guard_on_the_24_holdout_pairs():
    """The hold-out pairs were written after tuning. The guard must not block a same-issue pair
    and catches the 6 pairs that differ only in place (115 to 120)."""
    pairs = load_duplicate_pairs("duplicate_pairs_holdout.csv")
    assert len(pairs) == 24 and sum(p["is_duplicate"] for p in pairs) == 14
    blocked_same = [p["pair_id"] for p in pairs if p["is_duplicate"] and place_conflicts(p["text_a"], p["text_b"])]
    caught = [p["pair_id"] for p in pairs if not p["is_duplicate"] and place_conflicts(p["text_a"], p["text_b"])]
    assert blocked_same == []
    assert caught == [115, 116, 117, 118, 119, 120]

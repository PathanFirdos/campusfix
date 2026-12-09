from app.duplicates import check_duplicate


class FakeEmbedder:
    def embed(self, texts):
        return [[0.0] * 384 for _ in texts]


class FakeStore:
    def __init__(self, candidates):
        self.candidates = candidates
        self.saved, self.attached = [], []

    def save_embedding(self, complaint_id, embedding):
        self.saved.append(complaint_id)

    def find_similar(self, embedding, category_code, exclude_id, limit=5):
        return self.candidates

    def attach_to_group(self, complaint_id, match):
        self.attached.append((complaint_id, match["id"]))
        return (7, 5 if match.get("duplicate_group_id") else 2)


def cand(cid, similarity, text, group=None, location=None):
    return {"id": cid, "category_code": "FAC_WIFI", "duplicate_group_id": group,
            "text": text, "location": location, "similarity": similarity}


def run(candidates, text="Wi-Fi is down in the Block B library", complaint_id=10, threshold=0.8):
    store = FakeStore(candidates)
    result = check_duplicate(complaint_id, text, "FAC_WIFI", embedder=FakeEmbedder(), store=store, threshold=threshold)
    return result, store


def test_similar_complaint_creates_a_group_of_two():
    r, store = run([cand(3, 0.93, "No internet in Block B library")])
    assert r.duplicate_of == 3 and r.group_id == 7 and r.affected_count == 2
    assert store.attached == [(10, 3)] and store.saved == [10]


def test_joining_an_existing_group_increases_the_count():
    r, _ = run([cand(3, 0.93, "No internet in Block B library", group=7)])
    assert r.affected_count == 5


def test_below_threshold_is_not_a_duplicate_but_the_embedding_is_saved():
    r, store = run([cand(3, 0.60, "Wi-Fi is slow in the hostel")])
    assert r.duplicate_of is None and store.attached == [] and store.saved == [10]


def test_look_alike_in_another_place_is_skipped():
    r, store = run([cand(3, 0.97, "Wi-Fi is down in the Block C library")])
    assert r.duplicate_of is None and store.attached == []


def test_skips_the_look_alike_and_takes_the_next_real_match():
    r, _ = run([cand(3, 0.97, "Wi-Fi is down in the Block C library"),
                cand(4, 0.90, "Block B library has no Wi-Fi")])
    assert r.duplicate_of == 4


def test_stops_at_the_first_candidate_below_the_threshold():
    r, _ = run([cand(3, 0.70, "Block B library Wi-Fi"), cand(4, 0.95, "Block B library Wi-Fi")])
    assert r.duplicate_of is None  # the list is sorted, so a later better one would be a bug in the store


def test_location_field_is_used_by_the_place_guard():
    r, _ = run([cand(3, 0.95, "Wi-Fi is down", location="Block C")], text="Wi-Fi is down in Block B")
    assert r.duplicate_of is None


def test_without_complaint_id_nothing_is_saved():
    r, store = run([cand(3, 0.99, "same")], complaint_id=None)
    assert r.duplicate_of is None and store.saved == [] and store.attached == []

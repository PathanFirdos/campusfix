"""Duplicate detection: is this complaint the same issue that someone already reported?

Three checks, all must pass:
  1. same category (done in the database query),
  2. the text means almost the same thing (embedding similarity >= threshold),
  3. the place details do not disagree (app/places.py).
Merging two different issues would hide a problem, so the checks lean towards "not a duplicate".
"""
from dataclasses import dataclass

from app import config, dup_store, embeddings, places


@dataclass
class DuplicateResult:
    duplicate_of: int | None = None
    group_id: int | None = None
    affected_count: int | None = None
    similarity: float | None = None
    reason: str = ""


def check_duplicate(
    complaint_id: int | None,
    text: str,
    category_code: str,
    location: str | None = None,
    embedder=None,
    store=dup_store,
    threshold: float | None = None,
) -> DuplicateResult:
    if complaint_id is None:
        return DuplicateResult(reason="Duplicate check skipped: no complaint_id, nothing to compare or save.")

    embedder = embedder or embeddings.get_embedder()
    threshold = config.DUPLICATE_THRESHOLD if threshold is None else threshold
    my_place_text = f"{text} {location or ''}"

    vector = embedder.embed([text])[0]
    store.save_embedding(complaint_id, vector)

    for candidate in store.find_similar(vector, category_code, exclude_id=complaint_id):
        if candidate["similarity"] < threshold:
            break  # the list is sorted, so nothing better follows
        conflicts = places.place_conflicts(my_place_text, f"{candidate['text']} {candidate.get('location') or ''}")
        if conflicts:
            continue  # looks the same but is about another place
        group_id, count = store.attach_to_group(complaint_id, candidate)
        return DuplicateResult(
            duplicate_of=candidate["id"], group_id=group_id, affected_count=count,
            similarity=round(float(candidate["similarity"]), 3),
            reason=f"Same issue as complaint {candidate['id']} (similarity {candidate['similarity']:.2f}); now {count} affected.",
        )
    return DuplicateResult(reason="No similar open complaint found.")

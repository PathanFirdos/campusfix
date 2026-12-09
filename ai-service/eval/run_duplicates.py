"""Choose the duplicate threshold and measure duplicate detection.

Run from the ai-service folder (venv active, `pip install -r requirements-ml.txt` done):

    python -m eval.run_duplicates              # tune the threshold on the 30 pairs in data/duplicate_pairs.csv
    python -m eval.run_duplicates --holdout    # run ONCE at the end on the 24 new pairs in data/duplicate_pairs_holdout.csv

The 30 tuning pairs are all used for tuning, because their similarities are printed and so cannot be kept hidden.
The 24 hold-out pairs were written after tuning and are only ever scored with the threshold chosen on the 30.
Do not change the code or the threshold after you have looked at the hold-out result.
"""
import argparse
import csv
from datetime import datetime
from pathlib import Path

from app import embeddings, places
from tests.data_loader import load_duplicate_pairs

THRESHOLDS = [t / 100 for t in range(30, 96)]


def similarities(pairs, embedder):
    texts = sorted({t for p in pairs for t in (p["text_a"], p["text_b"])})
    vectors = dict(zip(texts, embedder.embed(texts)))
    return {p["pair_id"]: sum(x * y for x, y in zip(vectors[p["text_a"]], vectors[p["text_b"]])) for p in pairs}


def metrics(pairs, sims, threshold, use_guard):
    tp = fp = fn = tn = 0
    wrong = []
    for p in pairs:
        predicted = sims[p["pair_id"]] >= threshold
        if use_guard and places.place_conflicts(p["text_a"], p["text_b"]):
            predicted = False
        actual = p["is_duplicate"]
        tp += predicted and actual
        fp += predicted and not actual
        fn += (not predicted) and actual
        tn += (not predicted) and not actual
        if predicted != actual:
            wrong.append((p["pair_id"], "merged different issues" if predicted else "missed a duplicate"))
    precision = tp / (tp + fp) if tp + fp else 1.0
    recall = tp / (tp + fn) if tp + fn else 1.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn, "tn": tn, "wrong": wrong}


def show(title, m):
    print(f"{title}: precision {m['precision']:.2f}, recall {m['recall']:.2f}, F1 {m['f1']:.2f}  "
          f"(correct merges {m['tp']}, wrong merges {m['fp']}, missed {m['fn']}, correctly kept apart {m['tn']})")
    for pair_id, what in m["wrong"]:
        print(f"    pair {pair_id}: {what}")


def save(pairs, sims, name):
    out = Path(__file__).resolve().parent / f"{name}_{datetime.now():%Y%m%d_%H%M}.csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["pair_id", "is_duplicate", "similarity", "place_conflict"])
        for p in pairs:
            w.writerow([p["pair_id"], int(p["is_duplicate"]), f"{sims[p['pair_id']]:.3f}",
                        ",".join(places.place_conflicts(p["text_a"], p["text_b"]))])
    print(f"Saved details to {out}")


def tune(pairs, sims):
    scores = {t: metrics(pairs, sims, t, True)["f1"] for t in THRESHOLDS}
    best = max(scores.values())
    good = [t for t in THRESHOLDS if scores[t] >= best - 1e-9]
    chosen = good[len(good) // 2]  # the middle of the good range, not its edge
    return chosen, good[0], good[-1], best


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--holdout", action="store_true", help="score the hold-out pairs (run once, at the end)")
    args = parser.parse_args()

    print("Loading the embedding model (first run downloads about 120 MB) ...")
    embedder = embeddings.get_embedder()

    tuning = load_duplicate_pairs("duplicate_pairs.csv")
    sims = similarities(tuning, embedder)

    print("\nSimilarity of every tuning pair (same issue should be high, look-alikes lower):")
    for p in tuning:
        kind = "same     " if p["is_duplicate"] else "different"
        conflict = ",".join(places.place_conflicts(p["text_a"], p["text_b"])) or "-"
        print(f"  pair {p['pair_id']:>3}  {kind}  similarity {sims[p['pair_id']]:.2f}  place conflict: {conflict}")

    chosen, low, high, best = tune(tuning, sims)
    lowest_same = min(sims[p["pair_id"]] for p in tuning if p["is_duplicate"])
    unblocked_diff = [sims[p["pair_id"]] for p in tuning
                      if not p["is_duplicate"] and not places.place_conflicts(p["text_a"], p["text_b"])]
    highest_diff = max(unblocked_diff) if unblocked_diff else 0.0

    print(f"\n=== TUNING PAIRS ({len(tuning)}) ===")
    print(f"Lowest similarity of a same-issue pair:                          {lowest_same:.2f}")
    print(f"Highest similarity of a different pair that the place guard does not catch: {highest_diff:.2f}")
    print(f"Best F1 {best:.2f} is reached by every threshold from {low:.2f} to {high:.2f}.")
    print(f"Chosen threshold (middle of that range): {chosen:.2f}   ->  put  DUPLICATE_THRESHOLD={chosen:.2f}  in your .env")
    show(f"\nWith place guard, threshold {chosen:.2f}", metrics(tuning, sims, chosen, True))
    show(f"Without place guard, threshold {chosen:.2f}", metrics(tuning, sims, chosen, False))
    save(tuning, sims, "duplicates_tuning")

    if args.holdout:
        holdout = load_duplicate_pairs("duplicate_pairs_holdout.csv")
        hsims = similarities(holdout, embedder)
        print(f"\n=== HOLD-OUT PAIRS ({len(holdout)}), threshold {chosen:.2f}, not re-tuned ===")
        for p in holdout:
            kind = "same     " if p["is_duplicate"] else "different"
            conflict = ",".join(places.place_conflicts(p["text_a"], p["text_b"])) or "-"
            print(f"  pair {p['pair_id']:>3}  {kind}  similarity {hsims[p['pair_id']]:.2f}  place conflict: {conflict}")
        show(f"\nWith place guard", metrics(holdout, hsims, chosen, True))
        show(f"Without place guard", metrics(holdout, hsims, chosen, False))
        save(holdout, hsims, "duplicates_holdout")
    else:
        print("\n(Hold-out pairs not scored. When you are completely finished, run once with --holdout.)")


if __name__ == "__main__":
    main()

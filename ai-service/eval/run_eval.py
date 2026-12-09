"""Measure how well the classifier + routing rule work on the 50 sample complaints.

Run from the ai-service folder, with the venv active and GEMINI_API_KEY set in .env:

    python -m eval.run_eval --set dev      # tune your prompt on this part
    python -m eval.run_eval --set test     # report this number (every 3rd complaint, never tune on it)
    python -m eval.run_eval --limit 5      # quick try with the first 5

It calls Gemini once per complaint. The free tier has rate limits, so there is a pause between calls.
"""
import argparse
import csv
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from app import classifier, routing
from tests.data_loader import load_categories_csv, load_org_csv, load_sample_complaints


def pick(complaints, which):
    if which == "test":
        return [c for c in complaints if int(c["id"]) % 3 == 0]
    if which == "dev":
        return [c for c in complaints if int(c["id"]) % 3 != 0]
    return complaints


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--set", choices=["all", "dev", "test"], default="all")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--pause", type=float, default=4.0, help="seconds between Gemini calls")
    args = parser.parse_args()

    org, cats = load_org_csv(), load_categories_csv()
    roles = sorted({p["role"] for p in org})
    complaints = pick(load_sample_complaints(), args.set)
    if args.limit:
        complaints = complaints[: args.limit]

    rows, by_lang = [], defaultdict(lambda: [0, 0])
    fallbacks = 0
    for i, c in enumerate(complaints, 1):
        cls = classifier.classify_complaint(c["text"], c["language"], c["department"] or None, cats, roles)
        res = routing.resolve_handler(org, cats, cls.category_code, department=c["department"] or None,
                                      about_role=cls.about_role)
        got_handler = res.handler["role"] if res.handler else None
        row = {
            "id": c["id"], "language": c["language"], "text": c["text"],
            "expected_category": c["expected_category"], "got_category": cls.category_code,
            "category_ok": cls.category_code == c["expected_category"],
            "expected_about": c["about_role"] or "", "got_about": cls.about_role or "",
            "about_ok": (cls.about_role or "") == (c["about_role"] or ""),
            "expected_handler": c["expected_handler_role"], "got_handler": got_handler or "",
            "handler_ok": got_handler == c["expected_handler_role"],
            "expected_priority": c["expected_priority"], "got_priority": cls.priority,
            "priority_ok": cls.priority == c["expected_priority"],
            "fallback": cls.used_fallback,
        }
        rows.append(row)
        by_lang[c["language"]][0] += row["handler_ok"]
        by_lang[c["language"]][1] += 1
        fallbacks += cls.used_fallback
        print(f"[{i}/{len(complaints)}] id {c['id']}: category {'OK' if row['category_ok'] else 'WRONG'}, "
              f"handler {'OK' if row['handler_ok'] else 'WRONG'}")
        if i < len(complaints):
            time.sleep(args.pause)

    n = len(rows)
    if not n:
        print("No complaints selected.")
        return

    def pct(key):
        return f"{sum(r[key] for r in rows)}/{n} ({100 * sum(r[key] for r in rows) / n:.0f}%)"

    print("\n=== RESULTS ===")
    print(f"Set: {args.set}, complaints: {n}, LLM failures (fallback): {fallbacks}")
    print(f"Category correct:      {pct('category_ok')}")
    print(f"Person-about correct:  {pct('about_ok')}")
    print(f"Handler correct:       {pct('handler_ok')}   <- the number that matters")
    print(f"Priority correct:      {pct('priority_ok')}")
    for lang, (ok, total) in by_lang.items():
        print(f"  Handler correct in {lang}: {ok}/{total}")

    wrong = [r for r in rows if not r["handler_ok"]]
    if wrong:
        print("\nWrong handlers (look at these to improve the prompt):")
        for r in wrong:
            print(f"  id {r['id']}: expected {r['expected_handler']} / {r['expected_category']}, "
                  f"got {r['got_handler']} / {r['got_category']}  |  {r['text'][:70]}")

    out = Path(__file__).resolve().parent / f"results_{args.set}_{datetime.now():%Y%m%d_%H%M}.csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print(f"\nSaved details to {out}")


if __name__ == "__main__":
    main()

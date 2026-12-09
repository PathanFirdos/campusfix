"""Load the demo CSV files so routing tests need no database."""
import csv
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "data"


def _read(name):
    with open(DATA / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def load_org_csv() -> list[dict]:
    return [
        {"id": int(r["id"]), "name": r["name"], "role": r["role"], "department": r["department"],
         "reports_to_id": int(r["reports_to_id"]) if r["reports_to_id"] else None}
        for r in _read("org_chart.csv")
    ]


def load_categories_csv() -> dict[str, dict]:
    return {
        r["category_code"]: {
            "category_code": r["category_code"],
            "description": r["description"],
            "complaint_type": r["complaint_type"],
            "first_handler_role": r["first_handler_role"],
            "deadline_hours": int(r["deadline_hours"]),
            "anonymous_allowed": r["anonymous_allowed"].strip().lower() == "yes",
        }
        for r in _read("categories.csv")
    }


def load_sample_complaints() -> list[dict]:
    return _read("sample_complaints_50.csv")


def load_duplicate_pairs(filename: str = "duplicate_pairs.csv") -> list[dict]:
    return [
        {"pair_id": int(r["pair_id"]), "text_a": r["text_a"], "text_b": r["text_b"],
         "is_duplicate": r["is_duplicate"].strip() == "1"}
        for r in _read(filename)
    ]

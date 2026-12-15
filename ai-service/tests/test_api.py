from fastapi.testclient import TestClient

from app import db
from app.main import app
from tests.data_loader import load_categories_csv, load_org_csv

client = TestClient(app)


def use_csv_data(monkeypatch):
    """Replace the database with the demo CSV data."""
    monkeypatch.setattr(db, "load_org", load_org_csv)
    monkeypatch.setattr(db, "load_categories", load_categories_csv)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_route_rejects_missing_text():
    r = client.post("/route", json={"language": "English"})
    assert r.status_code == 422


def test_route_rejects_bad_skip_levels():
    r = client.post("/route", json={"text": "test complaint", "skip_levels": 9})
    assert r.status_code == 422


def test_route_matches_contract(monkeypatch):
    use_csv_data(monkeypatch)
    r = client.post("/route", json={"text": "No water in Block A washroom", "department": "CSE",
                                    "category_code": "FAC_WATER"})
    assert r.status_code == 200
    body = r.json()
    for key in ["category_code", "handler_org_id", "handler_role", "priority",
                "duplicate_of", "duplicate_group_id", "needs_clarification", "reasoning"]:
        assert key in body
    assert body["handler_role"] == "Maintenance Supervisor"


def test_route_hod_complaint_skips_the_hod(monkeypatch):
    use_csv_data(monkeypatch)
    r = client.post("/route", json={"text": "HOD does not listen to us", "department": "CSE",
                                    "category_code": "HOD_COMPLAINT", "about_role": "HOD"})
    body = r.json()
    assert body["handler_role"] == "Dean Academics"
    assert body["about_org_id"] != body["handler_org_id"]


def test_route_returns_503_when_database_down(monkeypatch):
    def broken():
        raise RuntimeError("no database")
    monkeypatch.setattr(db, "load_org", broken)
    r = client.post("/route", json={"text": "Wi-Fi is down"})
    assert r.status_code == 503


def test_route_uses_the_classifier_when_no_category_is_given(monkeypatch):
    from app import classifier
    use_csv_data(monkeypatch)
    monkeypatch.setattr(
        classifier, "classify_complaint",
        lambda *a, **k: classifier.Classification("HOD_COMPLAINT", "HOD", "medium", False, None, "fake"),
    )
    r = client.post("/route", json={"text": "HOD does not listen to us", "department": "CSE"})
    body = r.json()
    assert r.status_code == 200
    assert body["category_code"] == "HOD_COMPLAINT"
    assert body["handler_role"] == "Dean Academics"
    assert body["priority"] == "medium"


def test_route_skips_the_classifier_when_category_is_given(monkeypatch):
    from app import classifier
    use_csv_data(monkeypatch)

    def must_not_be_called(*a, **k):
        raise AssertionError("classifier should not run")
    monkeypatch.setattr(classifier, "classify_complaint", must_not_be_called)
    r = client.post("/route", json={"text": "No water in Block A", "category_code": "FAC_WATER", "department": "CSE"})
    assert r.status_code == 200 and r.json()["handler_role"] == "Maintenance Supervisor"


def test_route_includes_duplicate_info_when_complaint_id_is_given(monkeypatch):
    from app import duplicates
    use_csv_data(monkeypatch)
    monkeypatch.setattr(
        duplicates, "check_duplicate",
        lambda *a, **k: duplicates.DuplicateResult(duplicate_of=5, group_id=2, affected_count=3,
                                                   similarity=0.9, reason="Same issue as complaint 5."),
    )
    r = client.post("/route", json={"text": "Wi-Fi down in Block B", "department": "CSE",
                                    "category_code": "FAC_WIFI", "complaint_id": 11})
    body = r.json()
    assert body["duplicate_of"] == 5 and body["duplicate_group_id"] == 2 and body["affected_count"] == 3


def test_a_broken_duplicate_check_never_breaks_routing(monkeypatch):
    from app import duplicates
    use_csv_data(monkeypatch)

    def broken(*a, **k):
        raise ModuleNotFoundError("sentence_transformers")
    monkeypatch.setattr(duplicates, "check_duplicate", broken)
    r = client.post("/route", json={"text": "Wi-Fi down in Block B", "category_code": "FAC_WIFI", "complaint_id": 11})
    assert r.status_code == 200
    assert r.json()["handler_role"] == "IT Head"
    assert "Duplicate check skipped" in r.json()["reasoning"]


def test_no_duplicate_check_without_complaint_id(monkeypatch):
    from app import duplicates
    use_csv_data(monkeypatch)

    def must_not_run(*a, **k):
        raise AssertionError("should not run")
    monkeypatch.setattr(duplicates, "check_duplicate", must_not_run)
    r = client.post("/route", json={"text": "Wi-Fi down in Block B", "category_code": "FAC_WIFI"})
    assert r.status_code == 200


def test_route_uses_about_department(monkeypatch):
    use_csv_data(monkeypatch)
    r = client.post("/route", json={"text": "Faculty member is rude in class", "department": "CSE",
                                    "category_code": "FAC_TEACHER", "about_role": "Faculty",
                                    "about_department": "IT"})
    body = r.json()
    assert r.status_code == 200
    assert body["handler_role"] == "HOD" and body["handler_org_id"] == 18
    assert body["about_org_id"] == 25  # Faculty IT


def test_route_asks_for_clarification_when_the_role_is_missing_in_that_department(monkeypatch):
    use_csv_data(monkeypatch)
    r = client.post("/route", json={"text": "Class teacher is rude", "department": "ENTC",
                                    "category_code": "FAC_TEACHER", "about_role": "Class Teacher"})
    body = r.json()
    assert r.status_code == 200
    assert body["needs_clarification"] is True and body["handler_org_id"] is None


from fastapi.testclient import TestClient

from app import db
from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_route_rejects_missing_text():
    r = client.post("/route", json={"language": "English"})
    assert r.status_code == 422


def test_route_matches_contract(monkeypatch):
    # No real database needed: replace the lookup with a fake person.
    monkeypatch.setattr(
        db, "find_person_by_role",
        lambda role, department=None: {"id": 5, "name": "Demo Admin Officer", "role": role, "department": "Administration"},
    )
    r = client.post("/route", json={"text": "No water in Block A washroom", "department": "CSE"})
    assert r.status_code == 200
    body = r.json()
    for key in ["category_code", "handler_org_id", "handler_role", "priority",
                "duplicate_of", "duplicate_group_id", "needs_clarification", "reasoning"]:
        assert key in body
    assert body["handler_org_id"] == 5


def test_route_returns_503_when_database_down(monkeypatch):
    def broken(role, department=None):
        raise RuntimeError("no database")
    monkeypatch.setattr(db, "find_person_by_role", broken)
    r = client.post("/route", json={"text": "Wi-Fi is down"})
    assert r.status_code == 503

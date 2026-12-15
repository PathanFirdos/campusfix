import pytest

from app import agent, classifier, db, duplicates
from tests.data_loader import load_categories_csv, load_org_csv


@pytest.fixture(autouse=True)
def csv_data(monkeypatch):
    monkeypatch.setattr(db, "load_org", load_org_csv)
    monkeypatch.setattr(db, "load_categories", load_categories_csv)


def run(**inputs):
    return agent.run_route({"text": "test complaint", "department": "CSE", **inputs})


def steps(state):
    """Names of the nodes that ran, in order."""
    return [line.split(":")[0] for line in state["trace"]]


def test_the_graph_has_the_expected_steps():
    nodes = set(agent.GRAPH.get_graph().nodes)
    assert {"load_data", "classify", "route", "check_duplicates", "respond"} <= nodes


def test_hod_complaint_goes_to_the_dean_and_skips_duplicates_without_a_complaint_id():
    state = run(category_code="HOD_COMPLAINT", about_role="HOD")
    assert state["response"]["handler_role"] == "Dean Academics"
    assert steps(state) == ["load_data", "classify", "route", "respond"]


def test_duplicates_are_checked_for_a_saved_complaint(monkeypatch):
    monkeypatch.setattr(duplicates, "check_duplicate",
                        lambda *a, **k: duplicates.DuplicateResult(duplicate_of=5, group_id=2, affected_count=3, reason="same"))
    state = run(category_code="FAC_WIFI", complaint_id=11)
    assert steps(state) == ["load_data", "classify", "route", "check_duplicates", "respond"]
    assert state["response"]["duplicate_of"] == 5 and state["response"]["affected_count"] == 3


def test_an_unclear_complaint_skips_the_duplicate_check(monkeypatch):
    def must_not_run(*a, **k):
        raise AssertionError("duplicate check should not run")
    monkeypatch.setattr(duplicates, "check_duplicate", must_not_run)
    state = run(category_code="OTHER", complaint_id=11)
    assert "check_duplicates" not in steps(state)


def test_the_classifier_is_used_when_no_category_is_given(monkeypatch):
    monkeypatch.setattr(classifier, "classify_complaint",
                        lambda *a, **k: classifier.Classification("SEC_GUARD", "Security Guard", "high", False, None, "fake"))
    state = run()
    assert state["response"]["category_code"] == "SEC_GUARD"
    assert state["response"]["handler_role"] == "Security Head"
    assert state["response"]["priority"] == "high"


def test_a_failing_duplicate_check_does_not_break_the_answer(monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("model missing")
    monkeypatch.setattr(duplicates, "check_duplicate", broken)
    state = run(category_code="FAC_WIFI", complaint_id=11)
    assert state["response"]["handler_role"] == "IT Head"
    assert "Duplicate check skipped" in state["response"]["reasoning"]


def test_database_failure_is_reported(monkeypatch):
    def broken():
        raise RuntimeError("no database")
    monkeypatch.setattr(db, "load_org", broken)
    with pytest.raises(agent.DatabaseUnavailable):
        run(category_code="FAC_WIFI")


def test_the_trace_is_returned_by_the_api():
    from fastapi.testclient import TestClient
    from app.main import app
    r = TestClient(app).post("/route", json={"text": "No water in Block A", "category_code": "FAC_WATER", "department": "CSE"})
    assert r.status_code == 200
    assert r.json()["trace"][0].startswith("load_data") and r.json()["trace"][-1].startswith("respond")


def test_about_department_reaches_the_routing_step():
    state = run(category_code="FAC_TEACHER", about_role="Faculty", about_department="IT")
    assert state["response"]["handler_role"] == "HOD"
    assert state["response"]["handler_org_id"] == 18  # HOD IT in data/org_chart.csv


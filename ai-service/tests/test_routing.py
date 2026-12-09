import pytest

from app.routing import resolve_handler
from tests.data_loader import load_categories_csv, load_org_csv, load_sample_complaints

ORG = load_org_csv()
CATS = load_categories_csv()


def person(role, department=None):
    for p in ORG:
        if p["role"] == role and (department is None or p["department"] == department):
            return p
    raise AssertionError(f"{role} {department} not in org chart")


def route(category, **kwargs):
    return resolve_handler(ORG, CATS, category, **kwargs)


def test_hod_complaint_goes_to_dean_never_to_the_hod():
    r = route("HOD_COMPLAINT", department="CSE", about_role="HOD")
    assert r.handler["role"] == "Dean Academics"
    assert r.about["role"] == "HOD"
    assert r.handler["id"] != r.about["id"]


def test_faculty_complaint_goes_to_hod_of_the_same_department():
    r = route("FAC_TEACHER", department="IT", about_role="Faculty")
    assert r.handler["role"] == "HOD"
    assert r.handler["department"] == "IT"


def test_warden_complaint_goes_to_admin_officer():
    r = route("HOSTEL", department="CSE", about_role="Warden")
    assert r.handler["role"] == "Admin Officer"


def test_no_person_named_uses_first_handler_role():
    r = route("FAC_WATER", department="CSE")
    assert r.handler["role"] == "Maintenance Supervisor"
    assert r.about is None


def test_lab_complaint_goes_to_lab_incharge_of_the_submitters_department():
    r = route("FAC_LAB", department="IT")
    assert r.handler["role"] == "Lab In-charge"
    assert r.handler["department"] == "IT"


def test_skip_level_sends_it_one_level_higher():
    normal = route("HOD_COMPLAINT", department="CSE", about_role="HOD")
    higher = route("HOD_COMPLAINT", department="CSE", about_role="HOD", skip_levels=1)
    assert normal.handler["role"] == "Dean Academics"
    assert higher.handler["role"] == "Principal"


def test_submitter_is_never_the_handler():
    dean = person("Dean Academics")
    r = route("HOD_COMPLAINT", department="CSE", about_role="HOD", submitter_org_id=dean["id"])
    assert r.handler["id"] != dean["id"]
    assert r.handler["role"] == "Principal"


def test_unknown_category_asks_for_clarification():
    r = route("NOT_A_CATEGORY")
    assert r.needs_clarification and r.handler is None


def test_category_that_needs_a_person_asks_for_clarification():
    r = route("STAFF_SUPERIOR", department="CSE")  # first_handler_role is not a real role
    assert r.needs_clarification


def test_nobody_above_the_top_person():
    r = route("HOD_COMPLAINT", department="CSE", about_role="Director")
    assert r.needs_clarification and r.handler is None


def test_all_50_sample_complaints_get_the_expected_handler_role():
    wrong = []
    for c in load_sample_complaints():
        r = route(c["expected_category"], department=c["department"] or None,
                  about_role=c["about_role"] or None)
        got = r.handler["role"] if r.handler else None
        if got != c["expected_handler_role"]:
            wrong.append((c["id"], c["expected_handler_role"], got))
        if r.handler and r.about:
            assert r.handler["id"] != r.about["id"], f"complaint {c['id']} routed to the accused"
    assert not wrong, f"wrong handler for (id, expected, got): {wrong}"

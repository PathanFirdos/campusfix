from fastapi import FastAPI, HTTPException

from app import classifier, db, duplicates, routing
from app.schemas import RouteRequest, RouteResponse

app = FastAPI(title="CampusFix AI service", version="0.4.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    """Check that the database answers."""
    try:
        with db.get_cursor() as cur:
            cur.execute("SELECT count(*) AS people FROM org_chart")
            return {"status": "ok", "org_chart_rows": cur.fetchone()["people"]}
    except Exception as exc:  # database down or not seeded
        raise HTTPException(status_code=503, detail=f"Database not available: {exc}")


@app.post("/route", response_model=RouteResponse)
def route(req: RouteRequest):
    """Classify the complaint (LLM), find the handler (org chart rule), check for duplicates.

    If the caller already knows the category (`category_code`), the LLM is skipped.
    Duplicate detection runs only when `complaint_id` is given (the complaint is saved in the database).
    """
    try:
        org = db.load_org()
        categories = db.load_categories()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database not available: {exc}")

    if req.category_code:
        cls = classifier.Classification(
            category_code=req.category_code, about_role=None, priority="low",
            needs_clarification=False, clarification_question=None,
            reasoning="Category given by the caller.",
        )
    else:
        roles = sorted({p["role"] for p in org})
        cls = classifier.classify_complaint(req.text, req.language, req.department, categories, roles)

    about_role = req.about_role or cls.about_role  # the caller's value wins
    result = routing.resolve_handler(
        org, categories, cls.category_code,
        department=req.department,
        about_role=about_role,
        submitter_org_id=req.submitter_org_id,
        skip_levels=req.skip_levels,
    )

    needs = cls.needs_clarification or result.needs_clarification
    question = cls.clarification_question
    if result.needs_clarification and not question:
        question = "Can you tell us who this complaint is about, or give more details?"

    # Duplicate check. It must never break routing, so any failure is only noted.
    dup = duplicates.DuplicateResult()
    if req.complaint_id and not needs and cls.category_code != "OTHER":
        try:
            dup = duplicates.check_duplicate(req.complaint_id, req.text, cls.category_code, req.location)
        except Exception as exc:
            dup = duplicates.DuplicateResult(reason=f"Duplicate check skipped ({type(exc).__name__}).")

    return RouteResponse(
        category_code=cls.category_code,
        handler_org_id=result.handler["id"] if result.handler else None,
        handler_role=result.handler["role"] if result.handler else None,
        about_org_id=result.about["id"] if result.about else None,
        priority=cls.priority,
        duplicate_of=dup.duplicate_of,
        duplicate_group_id=dup.group_id,
        affected_count=dup.affected_count,
        needs_clarification=needs,
        clarification_question=question if needs else None,
        reasoning=" ".join(x for x in (cls.reasoning, result.reason, dup.reason) if x).strip(),
    )

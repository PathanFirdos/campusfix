from fastapi import FastAPI, HTTPException

from app import db
from app.schemas import RouteRequest, RouteResponse

app = FastAPI(title="CampusFix AI service", version="0.1.0")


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
    """STUB: always answers with the Admin Officer.

    The real routing (LangGraph agent, org chart rule, duplicates) replaces this next.
    The response shape already matches the API contract, so the gateway can be built now.
    """
    try:
        handler = db.find_person_by_role("Admin Officer")
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database not available: {exc}")

    return RouteResponse(
        category_code="OTHER",
        handler_org_id=handler["id"] if handler else None,
        handler_role=handler["role"] if handler else None,
        priority="low",
        reasoning="Stub answer: every complaint goes to the Admin Officer until the routing agent is built.",
    )

from fastapi import FastAPI, HTTPException

from app import agent, db
from app.schemas import RouteRequest, RouteResponse

app = FastAPI(title="CampusFix AI service", version="0.5.0")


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
    """Run the LangGraph routing agent: load data, classify, find the handler, check duplicates.

    The steps live in app/agent.py. If the caller gives `category_code`, the LLM is skipped.
    Duplicate detection runs only when `complaint_id` is given (the complaint is saved in the database).
    """
    try:
        final_state = agent.run_route(req.model_dump())
    except agent.DatabaseUnavailable as exc:
        raise HTTPException(status_code=503, detail=f"Database not available: {exc}")
    return RouteResponse(**final_state["response"], trace=final_state["trace"])

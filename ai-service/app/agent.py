"""The routing agent, built as a LangGraph graph.

Before: /route was one long function. Now each decision is its own step (a "node"),
and the steps are connected by "edges". This makes the flow visible, testable and easy to extend
(for example a human-approval step later).

    START -> load_data -> classify -> route -> (check_duplicates) -> respond -> END
                                         \\___________________________/
                                       skipped when it makes no sense to check

Every node reads the shared "state", adds its own result, and appends one line to `trace`,
so the answer can show exactly what the agent did and why.
"""
import operator
from typing import Annotated, Any, TypedDict

from langgraph.graph import END, START, StateGraph

from app import classifier, db, duplicates, routing


class DatabaseUnavailable(Exception):
    """The org chart or categories could not be loaded."""


class AgentState(TypedDict, total=False):
    # ---- inputs (copied from the request) ----
    complaint_id: int | None
    text: str
    language: str
    department: str | None
    submitter_org_id: int | None
    location: str | None
    about_role: str | None
    about_department: str | None
    skip_levels: int
    category_code: str | None
    # ---- results added by the nodes ----
    org: list[dict]
    categories: dict[str, dict]
    classification: classifier.Classification
    routing: routing.RoutingResult
    duplicate: duplicates.DuplicateResult
    response: dict[str, Any]
    # `operator.add` tells LangGraph to APPEND to this list instead of replacing it
    trace: Annotated[list[str], operator.add]


# ------------------------------------------------------------------ nodes
def load_data(state: AgentState) -> dict:
    try:
        org = db.load_org()
        categories = db.load_categories()
    except Exception as exc:
        raise DatabaseUnavailable(str(exc)) from exc
    return {"org": org, "categories": categories,
            "trace": [f"load_data: {len(org)} people in the org chart, {len(categories)} categories"]}


def classify(state: AgentState) -> dict:
    if state.get("category_code"):
        cls = classifier.Classification(
            category_code=state["category_code"], about_role=None, priority="low",
            needs_clarification=False, clarification_question=None,
            reasoning="Category given by the caller.",
        )
        return {"classification": cls, "trace": [f"classify: category {cls.category_code} given by the caller (LLM skipped)"]}

    roles = sorted({p["role"] for p in state["org"]})
    cls = classifier.classify_complaint(state["text"], state.get("language", "English"),
                                        state.get("department"), state["categories"], roles)
    note = " (LLM unavailable, sent for manual sorting)" if cls.used_fallback else ""
    return {"classification": cls,
            "trace": [f"classify: category {cls.category_code}, about {cls.about_role or 'nobody'}, priority {cls.priority}{note}"]}


def route(state: AgentState) -> dict:
    cls = state["classification"]
    about_role = state.get("about_role") or cls.about_role  # the caller's value wins
    result = routing.resolve_handler(
        state["org"], state["categories"], cls.category_code,
        department=state.get("department"), about_role=about_role,
        submitter_org_id=state.get("submitter_org_id"), skip_levels=state.get("skip_levels", 0),
        about_department=state.get("about_department"),
    )
    who = result.handler["role"] if result.handler else "nobody (needs clarification)"
    return {"routing": result, "trace": [f"route: handler is {who}"]}


def check_duplicates(state: AgentState) -> dict:
    cls = state["classification"]
    try:
        dup = duplicates.check_duplicate(state["complaint_id"], state["text"], cls.category_code, state.get("location"))
    except Exception as exc:  # a failing duplicate check must never stop the routing
        dup = duplicates.DuplicateResult(reason=f"Duplicate check skipped ({type(exc).__name__}).")
    outcome = f"same issue as complaint {dup.duplicate_of}" if dup.duplicate_of else "no duplicate"
    return {"duplicate": dup, "trace": [f"check_duplicates: {outcome}"]}


def respond(state: AgentState) -> dict:
    cls, result = state["classification"], state["routing"]
    dup = state.get("duplicate") or duplicates.DuplicateResult()

    needs = cls.needs_clarification or result.needs_clarification
    question = cls.clarification_question
    if result.needs_clarification and not question:
        question = "Can you tell us who this complaint is about, or give more details?"

    response = {
        "category_code": cls.category_code,
        "handler_org_id": result.handler["id"] if result.handler else None,
        "handler_role": result.handler["role"] if result.handler else None,
        "about_org_id": result.about["id"] if result.about else None,
        "priority": cls.priority,
        "duplicate_of": dup.duplicate_of,
        "duplicate_group_id": dup.group_id,
        "affected_count": dup.affected_count,
        "needs_clarification": needs,
        "clarification_question": question if needs else None,
        "reasoning": " ".join(x for x in (cls.reasoning, result.reason, dup.reason) if x).strip(),
    }
    return {"response": response, "trace": ["respond: answer prepared"]}


# ------------------------------------------------------------------ the decision (a "conditional edge")
def after_route(state: AgentState) -> str:
    """Should we look for duplicates? Only for a saved complaint that is clear and has a real category."""
    cls, result = state["classification"], state["routing"]
    if not state.get("complaint_id"):
        return "respond"
    if cls.needs_clarification or result.needs_clarification or cls.category_code == "OTHER":
        return "respond"
    return "check_duplicates"


def build_graph():
    graph = StateGraph(AgentState)
    graph.add_node("load_data", load_data)
    graph.add_node("classify", classify)
    graph.add_node("route", route)
    graph.add_node("check_duplicates", check_duplicates)
    graph.add_node("respond", respond)

    graph.add_edge(START, "load_data")
    graph.add_edge("load_data", "classify")
    graph.add_edge("classify", "route")
    graph.add_conditional_edges("route", after_route, {"check_duplicates": "check_duplicates", "respond": "respond"})
    graph.add_edge("check_duplicates", "respond")
    graph.add_edge("respond", END)
    return graph.compile()


GRAPH = build_graph()


def run_route(inputs: dict) -> dict:
    """Run the agent. Returns the final state (the answer is in ["response"], the steps in ["trace"])."""
    return GRAPH.invoke({**inputs, "trace": []})


if __name__ == "__main__":
    # Print the graph as a diagram:  python -m app.agent
    print(GRAPH.get_graph().draw_mermaid())

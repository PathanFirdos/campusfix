# Routing agent design (LangGraph)

> File: `ai-service/app/agent.py`. Read this before an interview. Every sentence here is something you can say.

## What it is, in one sentence
`/route` runs a **LangGraph graph**: a set of small steps (nodes) connected in order, sharing one state. One step uses an LLM (Gemini). The other steps are plain code, so the safety decisions are never left to the LLM.

Honest wording: this is an **agentic workflow** (a fixed graph with one LLM step and a conditional branch). It is not an autonomous agent that decides its own tools. The MCP step later lets an LLM call tools.

## The graph

```mermaid
flowchart LR
  S([start]) --> L[load_data]
  L --> C[classify]
  C --> R[route]
  R -->|saved, clear complaint| D[check_duplicates]
  R -->|no complaint_id, unclear, or OTHER| P[respond]
  D --> P
  P --> E([end])
```

## The shared state
A dictionary that every node reads and adds to. The inputs come from the request. Each node adds its result: `org`, `categories`, `classification`, `routing`, `duplicate`, `response`. The `trace` list **appends** (it uses `operator.add`), so every node leaves one line that says what it did.

## The nodes
| Node | What it does | Uses |
|---|---|---|
| `load_data` | Loads the org chart and categories from PostgreSQL. A failure becomes `DatabaseUnavailable`, which the API turns into a 503 | `db.py` |
| `classify` | Gemini picks the category, the person it is about, and the priority. The code validates every answer. If the caller gave a category, the LLM is skipped | `classifier.py` |
| `route` | The org chart rule finds the handler: the manager of the person complained about, never the accused, never the submitter | `routing.py` (no LLM) |
| `check_duplicates` | Embedding similarity plus the place guard, then groups the complaint | `duplicates.py`, pgvector |
| `respond` | Builds the final answer: handler, priority, duplicate info, reasoning | |

## The decision (conditional edge)
After `route`, the function `after_route` chooses the next step. It goes to `check_duplicates` only when there is a saved complaint (`complaint_id`), the complaint is clear, and the category is not `OTHER`. Otherwise it goes straight to `respond`.

## What happens when things fail
- **Gemini is down or answers badly:** retried 3 times, then the complaint goes to the Admin Officer for manual sorting. The reporter is not bothered.
- **Gemini invents a category or role:** the code replaces it (`OTHER`) or drops it, so it can never reach the routing rule.
- **The duplicate check fails** (for example the model is not installed): the answer still returns, and the reasoning says "Duplicate check skipped".
- **The database is down:** the API answers 503, not a crash.

## Why LangGraph and not one function
1. **Each decision is a visible step.** The `trace` in the answer shows exactly what happened. That helps debugging, demos and trust.
2. **Each step is testable alone**, and the whole flow is tested with fakes (`tests/test_agent.py`).
3. **It grows without rewriting.** Planned additions: a human-approval step before escalating to top authorities, a state checkpoint so a half-finished run can resume, and an MCP tool step.

## Interview questions and short answers

**Why did you use LangGraph?**
The routing is a flow with a branch and several steps that can fail on their own. A graph makes each step and each decision explicit, testable, and easy to extend, for example with a human-approval step.

**How do you stop the LLM from sending a complaint to the wrong person?**
The LLM only suggests a category, a role and a priority. Code checks every answer against the real category list and org chart. The handler is chosen by a plain rule: the accused's manager, never the accused or the submitter. A database constraint enforces the same rule a second time.

**What if Gemini is unavailable?**
It retries, then falls back to the Admin Officer for manual sorting, and the request still succeeds. This is tested.

**How did you test it?**
60 automated tests with fakes for the LLM, the database and the embeddings, plus a test against a real PostgreSQL with pgvector. For accuracy, 50 synthetic complaints split into tuning and held-out sets (16 of 16 correct handlers on the held-out set), and 54 duplicate pairs (21 of 24 correct on the held-out pairs).

**Is it a real agent?**
It is an agentic workflow: a fixed graph with one LLM step. I chose that on purpose for a safety-sensitive task. The next step is an MCP server that exposes the same steps as tools.

**What would you improve?**
Test on real student complaints, handle Hinglish better, add an LLM check for borderline duplicate pairs, and add human approval before escalation to top authorities.

## API change
`/route` now also returns `trace` (a list of strings). Add this to section B of `docs/02_api_contract.md`. The gateway can ignore it or show it to admins.

## Try it
- Run the service: `uvicorn app.main:app --reload`, then open `http://localhost:8000/docs`, try `POST /route`, and read the `trace`.
- Print the diagram from the code: `python -m app.agent`

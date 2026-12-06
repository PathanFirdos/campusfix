# Architecture

> Draft. GitHub shows the diagram below automatically.

```mermaid
flowchart LR
  U[React app] --> G[Node.js gateway :3000]
  G --> A[FastAPI AI service :8000]
  A --> L[LangGraph routing agent]
  L --> M[MCP server :8001]
  M --> D[(PostgreSQL :5432)]
  G --> D
  S[Spring Boot SLA service :8080] --> D
  A --> F[LangChain FAQ assistant]
  G -. photos .-> P[(S3 or local uploads)]
```

## Flow of one complaint
1. The user submits a complaint in React.
2. The gateway checks the login, saves the complaint (`open`) and the reporter in `complaint_identity`.
3. The gateway calls the AI service `POST /route`.
4. The LangGraph agent runs: classify -> find handler (MCP `find_handler`) -> check duplicates (MCP `search_similar_complaints`) -> set priority.
5. The gateway saves the result and returns it to React.
6. The handler sees it on the dashboard and updates the status.
7. The SLA service checks deadlines every 15 minutes and escalates overdue complaints up the org chart. Top levels wait for approval.
8. When the handler marks it `resolved`, the reporter confirms, and it becomes `closed`.

## Environments
| Where | How it runs |
|---|---|
| Local | `docker compose up` (PostgreSQL, gateway, AI service, MCP server, SLA service) |
| Kubernetes | kind cluster with one Deployment and Service per component, plus a CronJob for the weekly report |
| AWS | Terraform: EC2 (or EKS for the final demo), RDS PostgreSQL, S3. Run `terraform destroy` after each test. |

## Environment variables (names only, never values)
`GEMINI_API_KEY`, `GEMINI_MODEL`, `DATABASE_URL`, `JWT_SECRET`, `AI_SERVICE_URL`, `SLA_SERVICE_URL`, `MCP_SERVER_URL`.

## CI/CD (GitHub Actions)
On every pull request: lint, run Pytest, Jest and JUnit, build Docker images. On merge to `main`: push images and deploy (later).

## Tests we will write
Pytest for routing and duplicates, including `data/sample_complaints_50.csv` and `data/duplicate_pairs.csv`. JUnit for escalation (a complaint about the HOD never goes to the HOD). Jest for login, roles and anonymity.

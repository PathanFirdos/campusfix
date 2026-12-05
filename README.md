# CampusFix

A college complaint platform. Students and staff report problems; AI routes each complaint to the right person, groups duplicates, and escalates to a senior if nobody acts in time. A complaint always goes one level above the person it is about, never to that person.

> Demo project built with fake data. Not used by any college yet.

## Folders
- frontend/    React app
- gateway/     Node.js API (login, roles, uploads)
- ai-service/  FastAPI + LangGraph routing agent
- mcp-server/  MCP tools used by the agent
- sla-service/ Spring Boot deadlines and escalation
- db/          PostgreSQL schema and seed data
- infra/       Kubernetes and Terraform
- docs/        API contract, design notes
- data/        fake org chart, sample complaints

## Setup
Copy .env.example to .env and add your own keys. Never commit .env.

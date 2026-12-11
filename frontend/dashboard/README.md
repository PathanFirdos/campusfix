# CampusFix handler dashboard

React (Vite) app for people who handle complaints. Version 1: sign in, see the complaints assigned to you,
filter by status, start work and mark a complaint resolved.

## Run it

1. Start the backend from the main folder: `docker compose up -d` (database, AI service, gateway).
2. In this folder: `npm install`, then `npm run dev`.
3. Open http://localhost:5173 and sign in with a staff account (for example the IT Head, `org8@demo.edu`).

## How it talks to the gateway

All calls go to `/api/...`. The Vite dev server forwards them to the gateway and removes `/api`
(see `vite.config.js`), so no CORS setup is needed. Set `GATEWAY_URL` to use another gateway address.

## What it does not do yet

- Admin approvals and identity reveal (the gateway endpoints exist; the screens do not).
- Production hosting. `npm run build` makes static files in `dist`; serving them (for example with nginx in Docker) is not set up.
- The token is kept in `sessionStorage` (it is cleared when the tab closes). Any script running on the page could read it, so the page must never load untrusted scripts. Tokens last 8 hours and cannot be revoked earlier.

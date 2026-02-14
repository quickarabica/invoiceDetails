# Invoice Console – Dev Guide

## Setup

- Prereqs: Node 18+ and npm.
- Install frontend deps: `npm install` (run inside `client/`).
- Install backend deps: `npm install` (run inside `server/`).
- Environment: create `server/.env` with Mongo connection and JWT secret (see `server/.env.example` if present). Default API URL expected by the frontend is `http://localhost:4000/api`; override with `VITE_API_URL` in `client/.env` if needed.

## Run backend (server)

1. In `server/`: `npm install` (first time).
2. Start dev server: `npm run dev` (or `npm start` if you prefer plain node).
3. API runs on port 4000 by default; adjust in `server/src/server.js` or env.
4. Optional: seed sample data with `npm run seed` (uses `scripts/seed.js`).

## Run frontend (client)

1. In `client/`: `npm install` (first time).
2. Start Vite dev server: `npm run dev`.
3. Vite serves at `http://localhost:5173` by default; it proxies API calls to `VITE_API_URL` when set.

## Common env vars

- Server: `MONGO_URI`, `JWT_SECRET`, `PORT` (default 4000).
- Client: `VITE_API_URL` (defaults to `http://localhost:4000/api`).

## Notes

- Login is required for most actions; token is stored in `localStorage`.
- Light/Dark mode toggle sits in the top nav.

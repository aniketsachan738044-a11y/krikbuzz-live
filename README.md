# Krikbuzz Live · Real-Time Cricket Match Centre with AI

A mobile-first live cricket match centre built for Round 2 (Full Stack Developer · Build). Every ball fans out over WebSockets in milliseconds, reconnecting clients replay every missed ball in exact sequence order, fans predict upcoming overs for a live leaderboard, chat is rate-limited and AI-moderated, and AI commentary + grounded Q&A never invent statistics or block the live feed.

---

## Test Accounts

| Role | Email | Password | Capabilities |
|---|---|---|---|
| **Admin** | `admin@krikbuzz.live` | `Admin@123` | All fan features + `POST /api/matches/:id/simulate` (start/pause/step/reset) |
| **Fan** | `fan@krikbuzz.live` | `Fan@123` | Predictions, leaderboard, moderated fan chat, Ask the match |

*(You can also sign up as a new fan via the UI or `POST /api/auth/signup`. Role is always enforced server-side as `fan`.)*

---

## Feature Status Checklist

### Mandatory
- [x] **M1 · Auth & roles** — bcrypt password hashing, JWT Bearer tokens, `fan` & `admin` enforced server-side (`401`/`403`). Self-assigning `admin` on signup is ignored.
- [x] **M2 · Live feed & data model** — Sequenced deliveries (`UNIQUE (match_id, seq)`), accurate scoreboard with runs, wickets, overs (**legal balls only** — wides & no-balls excluded), run rate, extras, batting/bowling cards, and fall of wickets. Always-live looping `demo` match (1 ball every 2.5s).
- [x] **M3 · Realtime & reconnect replay** — Native WebSocket hub at `/ws?matchId=<id>&since=<seq>`. Race-free buffer → DB replay → deduplicated live flush guarantees every missed ball arrives in strict ascending `seq` order with zero gaps/dupes. Pre-serialized broadcast for sub-second fan-out to 50+ clients.
- [x] **M4 · Predictions & leaderboard** — Predict next over (`0-5`, `6-10`, `11+`). Locked as soon as the over starts (`409`), one prediction per fan per over enforced at the DB level (`UNIQUE`), auto-scored on over completion (`10` exact / `3` adjacent / `0` miss), live leaderboard updates via WS.
- [x] **M5 · Fan chat** — Realtime per-match chat, sliding-window rate limit (**5 msgs / 10s** → HTTP `429`), two-layer moderation (fast English/Hinglish profanity/threat filter + LLM semantic classifier → HTTP `422` without persisting or broadcasting).
- [x] **M6 · AI features** — **(a)** Non-blocking 1-line commentary upgraded asynchronously after the ball is already broadcast; **(b)** Grounded "Ask the match" built on SQL-computed `MatchFactSheet`, explicit out-of-scope refusal, and a deterministic numeric hallucination guardrail.
- [x] **M7 · Product quality** — Mobile-first broadcast UI with bottom nav tabs, desktop 3-column command centre, `aria-live` score/wicket announcements, keyboard/focus support, loading/empty/error states, unit + contract + 50-client WS load tests.

### Good to Have
- [x] **G1 · Multi-instance WS scaling** — Redis pub/sub adapter (`ioredis`) + `docker-compose.yml` running **2 app instances** behind Nginx with PostgreSQL and Redis. Falls back cleanly to single-instance mode when `REDIS_URL` is omitted.
- [x] **G2 · AI innings summary** — Automatically generates a headline + **3 grounded highlights** whenever an innings ends (`GET /api/matches/:id/summaries` + live WS event).

### Bonus
- [x] **PWA offline scorecard** — `manifest.webmanifest` + `sw.js` Service Worker caching the app shell and latest match snapshot with an offline banner.
- [x] **Voice "Ask the match"** — Web Speech API microphone input inside the Ask AI panel.
- [x] **Web Push notifications for wickets** — VAPID Web Push endpoints (`/api/push/*`) + Service Worker push handler + bell toggle button.

---

## Required API & WebSocket Contract

| Method / Protocol | Path | Notes |
|---|---|---|
| `GET` | `/api/health` | Returns `{ "status": "ok", ... }` |
| `POST` | `/api/auth/signup` | `{ email, password, name }` → `{ token, user }` |
| `POST` | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/matches` | Lists all matches with live scoreboards (`demo` included) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Returns `{ balls: [...] }` strictly after `seq` in ascending order |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Every ball message has `{ "type": "ball", "seq": <int>, "ball": {...}, "scoreboard": {...} }` |
| `POST` | `/api/matches/:id/predictions` | Auth required. `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Ranked fan leaderboard |
| `POST` | `/api/matches/:id/chat` | Auth required. `{ text }`. `429` if > 5/10s, `422` if abusive |
| `POST` | `/api/matches/:id/ask` | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST` | `/api/matches/:id/simulate` | **Admin only** (`401`/`403` otherwise). Supports `{ action, count }` |

---

## Quick Start (Local — Zero External Setup)

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template (optional — works out of the box with embedded PGlite Postgres!)
cp .env.example .env

# 3. Start backend (port 3001) + frontend (port 5173)
npm run dev
```

Open **http://localhost:5173**. By default, with no `DATABASE_URL`, the server runs **embedded persistent PostgreSQL (PGlite)** inside `server/data/pgdata` — same SQL dialect and constraints as production PostgreSQL.

Add ONE free API key in `.env` (`GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY`) to enable live LLM commentary, semantic chat moderation, Q&A, and innings summaries. Without a key, deterministic grounded engines keep every feature working accurately.

---

## Scaled Multi-Instance Mode (G1: 2 Instances + Redis + Postgres)

```bash
docker compose up --build
```

This launches:
- `postgres` (PostgreSQL 16)
- `redis` (Redis 7 pub/sub)
- `app-1` (runs the live simulator + WS hub)
- `app-2` (serves WS clients & receives every event over Redis pub/sub)
- `nginx` (load balances HTTP + WebSocket upgrades on **http://localhost:8080**)

---

## Testing

```bash
# Typecheck server & client
npm run typecheck

# Build production bundle (single-origin: Express serves built React client)
npm run build

# Run unit + full REST/WebSocket contract tests
npm test

# Run 50-client concurrent WebSocket fan-out latency test (target < 1000ms)
npm run test:load

# Verify EVERY required contract endpoint & WS replay against your deployed live URL
npm run verify:live -- https://your-live-url.com
```

---

## Production Deployment (Single-Origin)

1. Push this repo to a **public GitHub repository** (ensure `.env` is ignored — never commit secrets).
2. Connect the repo to **Render** (using the included `render.yaml`), **Railway**, or **Fly.io**.
3. Attach a free **PostgreSQL** database (`DATABASE_URL` env var — Neon, Supabase, or Render Postgres).
4. Set `JWT_SECRET` (random string) and optionally `GROQ_API_KEY` or `GEMINI_API_KEY`.
5. Verify `GET /api/health` returns `{ "status": "ok" }` and open the live URL in an incognito window.

---

## AI Usage Log

| Area | How AI was used | What I verified / own |
|---|---|---|
| Architecture & scaffolding | Drafted monorepo structure, TypeScript types, and Express/ws boilerplate | Reviewed all route contracts, exact JSON schemas, and RBAC checks |
| WebSocket replay & scaling | Drafted buffering + Redis pub/sub envelope pattern | Verified zero gaps/dupes with automated reconnect test and 50-client load test |
| AI grounding & moderation | Drafted prompt templates, rule filters, and numeric verification guardrail | Unit-tested hallucination rejection, out-of-scope refusal, and HTTP `422` abuse blocking |
| Frontend & PWA | Drafted responsive Tailwind components, Service Worker, and Voice input hook | Verified mobile/desktop layouts, accessibility labels, and offline snapshot behavior |
| Documentation | Drafted README and ARCHITECTURE Mermaid diagrams | Checked accuracy against actual implemented code and database schema |

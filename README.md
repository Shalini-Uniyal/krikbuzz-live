# Krikbuzz Live

A real‑time cricket **match centre**: every ball reaches every fan in well under a second,
a fan who drops their network catches up without missing a ball, and the app feels alive with
AI commentary, over‑by‑over predictions, a live leaderboard, fan chat and "Ask the match".

> **Live demo:** https://krikbuzz-live-5drg.onrender.com
> **Demo match id:** `demo` — the simulator is always live (≥1 ball every 2.5 s, looping forever).

**What we built (3 lines):**
1. A mobile‑first live match centre (scoreboard, ball‑by‑ball feed, predictions, leaderboard, chat, Ask‑the‑match) backed by a Node/Express/TypeScript API + WebSocket hub.
2. A self‑driving ball simulator for the always‑live `demo` match, persisting every sequenced delivery so a reconnecting fan is replayed exactly the balls they missed.
3. AI commentary per ball and grounded Q&A over stored data — with guardrails that refuse what the data can't answer instead of inventing numbers.

---

## Quick start (local, zero external services)

Requires Node ≥ 20.

```bash
npm install
cp server/.env.example server/.env        # SQLite + mock LLM by default
npm run db:push                           # create SQLite tables
npm run dev                               # API + simulator on http://localhost:8080
```

Open http://localhost:8080 — the simulator is already bowling. For a live‑reloading UI:

```bash
npm run dev:client                        # Vite on http://localhost:5173 (proxies /api + /ws)
```

The API also serves the built client in production (`npm run build && npm start`).

### Test logins

| Role | Email | Password |
|---|---|---|
| **admin** | `admin@krikbuzz.dev` | `admin12345` |

The admin is pre‑seeded on boot and is the account used by the contract test. **Fans self‑register** —
sign up in the app or `POST /api/auth/signup` (no seed needed).

> **Scope of the admin account.** The credentials above are published **on purpose** so the judges can
> log in and exercise the admin‑only endpoint (`POST /api/matches/:id/simulate`) on the throwaway `demo`
> match. The account has **no** power beyond that: there is no user data, no destructive action and no
> PII in the demo. In a real deployment these would be rotated to a secret value (set `ADMIN_PASSWORD`)
> and never committed; for the judging window the demo login is intentional. (Secrets such as
> `JWT_SECRET` and `ADMIN_PASSWORD` are provided as env vars on the host, never committed — see the
> `.env.example` and the deployment section below.)

### Tests

```bash
npm test                                  # unit tests (scorecard, buckets, moderation)
npm run contract -w server                # end‑to‑end contract test (23 checks)
npm run loadtest -w server                # 50 WebSocket clients: fan‑out + reconnect replay
```

---

## Architecture

```
┌──────────────┐   REST + WebSocket    ┌────────────────────────┐
│  React SPA   │◀─────────────────────▶│  Express API + WS hub   │
│ (mobile‑first)│   /api, /ws           │  (Node / TypeScript)    │
└──────────────┘                       └───────┬────────┬────────┘
                                               │        │
                        register‑then‑backfill │        │ pub/sub (optional, G1)
                                               ▼        ▼
                                        ┌──────────┐  ┌────────┐
                                        │ Postgres │  │ Redis  │
                                        │ (Prisma) │  └────────┘
                                        └──────────┘
                                               ▲
                                    ┌──────────┴───────────┐
                                    │  Ball simulator       │──▶ LLM (commentary, Q&A, moderation)
                                    │  (drives match demo)  │
                                    └───────────────────────┘
```

- **Server:** Node + Express + TypeScript, Prisma ORM, native `ws`.
- **DB:** SQLite in dev (`file:./dev.db`), Postgres in production — schema is enum‑free for portability.
- **Client:** React + Vite + TypeScript + Tailwind (dark, mobile‑first, a11y basics).
- **Realtime:** native WebSockets. Optional Redis pub/sub fans events across instances (bonus G1).
- **LLM:** provider‑agnostic (`mock | groq | gemini | openrouter`). Without a key the **mock** provider
  produces deterministic commentary/answers so the demo never blocks. Set `LLM_PROVIDER` + an API key
  to switch to a real model. The active provider is **verifiable at runtime** — the server logs it on
  boot (`llm=<provider> | redis=on/off | sim=on/off`), so you can confirm from the host logs which
  provider is actually live rather than take it on trust.

---

## Required contract (implemented)

| Method & path | Purpose |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup {email,password,name}` | `{ token, user }` |
| `POST /api/auth/login {email,password}` | `{ token, user }` |
| `GET /api/matches` | list of matches |
| `GET /api/matches/:id/balls?since=<seq>` | every ball after `seq`, ascending |
| `WS /ws?matchId=<id>&since=<seq>` | live ball stream (`{"type":"ball","seq":n,...}`) |
| `POST /api/matches/:id/predictions {innings,over,bucket}` | bucket `0-5` \| `6-10` \| `11+` |
| `GET /api/matches/:id/leaderboard` | live leaderboard |
| `POST /api/matches/:id/chat {text}` | fan chat (429 rate‑limited, 422 moderated) |
| `POST /api/matches/:id/ask {question}` | `{ "answer": "..." }` |
| `POST /api/matches/:id/simulate` | **admin only** — force simulated ball(s) |

Auth is Bearer‑token (JWT). Roles `fan` / `admin` are enforced **on the server**.

---

## Feature status

| Area | Status |
|---|---|
| `GET /api/health` | ✅ |
| Auth — signup/login, bearer JWT, roles | ✅ |
| `GET /api/matches`, `balls?since=` | ✅ |
| `WS /ws?matchId=&since=` with reconnect replay | ✅ |
| Predictions — buckets `0-5` / `6-10` / `11+` | ✅ |
| Leaderboard | ✅ |
| Fan chat — 5/10 s rate limit, AI moderation → `422` | ✅ |
| Ask the match — `{answer}`, grounded, refuses off‑data | ✅ |
| Admin‑only `POST /simulate` | ✅ |
| Per‑ball AI commentary | ✅ |
| **G2** — innings summary | ✅ |
| **G1** — Redis pub/sub, multi‑instance | 🟡 coded; active once `REDIS_URL` is set |
| Bonus — PWA (installable + offline app shell; live data needs a connection) | ✅ |
| Bonus — voice "Ask" (Web Speech API) | ✅ |
| Bonus — push notifications | ❌ not built |

---

## How a reconnecting fan gets every missed ball

The classic race is: *read history* then *start listening* — a ball delivered between the two steps
is lost. We close it with **register‑then‑backfill** ([hub.ts](server/src/realtime/hub.ts)):

1. **Register first.** The socket joins the match's client set immediately, so anything fanned out
   from that instant is buffered (not dropped).
2. **Backfill.** Query the DB for balls with `seq > since` and send them in ascending order.
3. **Flush.** Release the buffered live messages, de‑duplicated by `type:seq`.

Because `seq` is a single monotonic counter per match (atomic `increment` on the match row), the
client simply remembers its last applied `seq` and reconnects with `since=<lastSeq>`. Result: **no
gaps, no duplicates, correct order** — the client dedupes any overlap by `seq`.

The realtime test (`server/scripts/loadtest.ts`) opens 50 WebSocket clients and asserts every ball
reaches **every** client, plus that a late client replays missed balls in order.

- **Localhost (one clock)** — `MAX end-to-end latency 6ms (SLA 1000ms) · Delivered to all clients 12/12 · PASS`.
- **Against the deployed link (cross-host)** — `Delivered to all clients 14/14 · reconnect replay ascending · PASS`.
  The per‑ball latency number is **not** comparable across hosts: the test host and Render disagree on the
  wall clock by ~1.9 s, which the raw `recvLocal − serverTs` includes. The test detects this and **skips** the
  latency assertion rather than report a fake figure — run it against localhost for a true same‑clock latency.

---

## Predictions & leaderboard

Before each over, a fan predicts the **runs bucket** for the next over (`0-5`, `6-10`, `11+`).
- **One prediction per fan per over** — enforced by a DB unique constraint `(userId, matchId, cycle, innings, over)`; a second attempt returns `409`.
- **Locked the moment the over starts** — any ball already bowled for that over returns `409`.
- **Scored when the over completes:** 10 points for the exact bucket, 3 for an adjacent one.
- The leaderboard recomputes from scored predictions and is pushed live via `leaderboard_updated`.

## Fan chat

- Real‑time per match; **rate limit 5 messages / 10 s** → `429`.
- **AI moderation** in two layers: a deterministic blocklist (leetspeak/‑Hindi aware) then an LLM
  classifier. Blocked messages return **`422`**. The LLM layer fails open, so a flaky model never
  locks chat.

## AI features & guardrails

- **Per‑ball commentary** — one line, generated from the ball data only. It is **fire‑and‑forget**:
  the ball is broadcast first, commentary is pushed later as a separate `{type:"commentary"}` event,
  so LLM latency can never block the live feed.
- **Ask the match** — the answer is **computed deterministically from stored data first**; the LLM
  only re‑phrases it. Every number in the LLM output is verified to appear in the computed facts, and
  if the model drifts we fall back to the deterministic answer. Questions the data can't answer are
  **refused**, never guessed.
- **Innings summary (G2)** — a 2‑sentence summary + 3 highlights emitted when an innings ends.

---

## Performance & "what breaks first at 100,000 fans"

Current single instance uses in‑process fan‑out (proven at 50 sockets, 6 ms delivery). In rough order
of what fails as load grows:

1. **Fan‑out from one process / one socket set.** All sockets live in one Node process; memory and the
   event loop become the limit. → Fix: horizontal scale with **Redis pub/sub** (already wired: set
   `REDIS_URL`; each instance re‑broadcasts, origin‑tagged to avoid echo — bonus G1).
2. **SQLite write lock.** One writer. → Fix: **Postgres** (already the prod path).
3. **The simulator writing a ball every 2.5 s is fine; the chat/prediction write path and rate‑limiter
   are per‑instance in memory.** → Fix: Redis‑backed token bucket + a single "tick" owner.
4. **Backfill queries on reconnect storms.** A thundering herd of reconnects re‑reads history. →
   Fix: cap `take` (already 10k), cache recent balls in Redis, and add a per‑match "snapshot" endpoint.
5. **DB connection pool exhaustion** when thousands of clients also poll REST. → Fix: read replicas,
   connection pooling (PgBouncer), and let the WS be the only source of live truth.

---

## Deployment

Single Render Web Service (API serves the built client) + managed Postgres:

1. Create a **Postgres** database (Render Postgres or [Neon](https://neon.tech)) and copy the URL.
2. Create a **Web Service** from the repo:
   - Build: `npm install && npm run build`
   - Start: `npm run db:push && npm start`
   - Env: `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `RUN_SIMULATOR=true`,
     `BALL_INTERVAL_MS=2500`, and optionally `LLM_PROVIDER` + `GROQ_API_KEY` / `GEMINI_API_KEY`.
   - Optional: `REDIS_URL` (Upstash) to enable multi‑instance pub/sub.
3. Health check path: `/api/health`.

---

## Tech choices

- **Native `ws` over Socket.IO** — the contract specifies a plain `/ws` endpoint and raw JSON messages.
- **Sequence counter on the match row** — one atomic increment gives a perfectly ordered, gap‑free feed with replay for free.
- **LLM provider abstraction with a mock** — the demo is fully functional and deterministic without any API key; adding a key upgrades quality, not correctness.
- **Zod at the boundary** — all HTTP input validated; invalid payloads return structured `400`s.

---

## Mobile, accessibility & states (M7)

What's actually in `client/src`:

- **Mobile‑first / responsive:** single‑column layout with a bottom tab bar sized for phones;
  `index.html` sets `viewport` + `viewport-fit=cover`, a `theme-color`, and installable PWA icons.
- **Accessibility:** live regions for changing content — `aria-live="polite"` on the ball feed,
  chat and answers, `aria-live="assertive"` for the score. The auth modal is a real dialog
  (`role="dialog"`, `aria-modal`, `aria-labelledby`, Esc to close). Errors use `role="alert"`,
  icon‑only buttons carry `aria-label`, tabs expose `aria-current`, and there is `.sr-only` text
  for screen readers.
- **Loading states:** a shared `Spinner` (`role="status"`, `aria-live="polite"`) while a match
  loads; the client exposes a connection state machine `connecting | live | reconnecting |
  loading | error`, and the header shows a live / reconnecting indicator.
- **Error states:** a shared `ErrorBox` (`role="alert"`) with a **Try again** action; auth and
  chat show inline errors, and a dropped network shows "Network unavailable — check your
  connection and try again."
- **Empty states:** a shared `Empty` component for "no balls / predictions / messages yet".

---

## AI usage log

Built with an AI coding assistant (TRAE, running an LLM). Disclosure:

- **AI‑produced:** the bulk of the source — scaffold, server routes/services, the WebSocket hub, the
  simulator, the React UI, tests and docs.
- **Human‑driven:** product scope, the realtime/reconnect protocol, the anti‑hallucination guardrails,
  the data model, and all review/verification — every build, test run and the deployment were run and
  checked by hand.
- **Runtime AI:** the app itself calls an LLM for commentary, "Ask" and chat moderation, behind a
  provider abstraction with a keyless deterministic **mock** fallback.


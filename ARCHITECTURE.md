# Krikbuzz Live — Architecture

A real‑time cricket match centre. This document covers the system diagram, the data model,
and the trade‑offs behind the main design decisions.

---

## 1. System overview

```
┌────────────────────┐  REST  (/api/*)   ┌──────────────────────────────┐
│   React SPA        │◀─────────────────▶│  Express API                  │
│   (Vite, mobile‑    │                   │  + native `ws` WebSocket hub  │
│   first, Tailwind)  │  WS  (/ws)        │  (Node 20 / TypeScript)       │
└────────────────────┘◀─────────────────▶│                                │
                                          └───┬──────────┬───────────┬────┘
                                              │          │           │
                          Prisma ORM          │          │ pub/sub   │ LLM calls
                                              ▼          ▼ (optional)▼
                                        ┌──────────┐ ┌─────────┐ ┌──────────────┐
                                        │ Postgres │ │  Redis  │ │ LLM provider │
                                        │ (SQLite  │ │ (Upstash│ │ mock | groq  │
                                        │  in dev) │ │  , G1)  │ │ gemini | ... │
                                        └──────────┘ └─────────┘ └──────────────┘
                                              ▲
                                    ┌─────────┴──────────┐
                                    │  Ball simulator     │
                                    │  (drives `demo`      │
                                    │   match, ~1 ball/2.5s)│
                                    └─────────────────────┘
```

**One deployable.** A single Render Web Service runs the API, the WebSocket hub, the ball
simulator **and** serves the built SPA from `client/dist`. There is no separate frontend host —
this keeps CORS/`/ws` routing trivial and the demo always‑on.

- **Server:** Node + Express + TypeScript, Prisma ORM, native `ws`.
- **Client:** React + Vite + TypeScript + Tailwind. Mobile‑first, dark theme.
- **DB:** SQLite in dev (`file:./dev.db`) → **Postgres** in prod. The Prisma provider is swapped
  at build time by `server/scripts/prepare-schema.mjs` based on `DATABASE_PROVIDER`.
- **Realtime:** native WebSockets. Optional Redis pub/sub fans events across instances (bonus G1).
- **LLM:** provider‑agnostic (`mock | groq | gemini | openrouter`). The **mock** provider is
  deterministic and keyless, so the demo never blocks.

---

## 2. Data model

Defined in [`server/prisma/schema.prisma`](server/prisma/schema.prisma). Deliberately **enum‑free**
(all enum‑like fields are `String`s validated by zod) so the identical schema runs on both SQLite
and Postgres.

### `User`
| Field | Type | Notes |
|---|---|---|
| `id` | String (cuid) | PK |
| `email` | String | **unique** |
| `passwordHash` | String | bcrypt |
| `name` | String | |
| `role` | String | `"fan"` \| `"admin"` — enforced server‑side |
| `createdAt` | DateTime | |

### `Match`
| Field | Type | Notes |
|---|---|---|
| `id` | String | PK (demo match is literally `"demo"`) |
| `name` / `teamA` / `teamB` / `venue` | String | display |
| `status` | String | `live` \| `innings_break` \| `completed` |
| `cycle` | Int | demo‑loop counter (match restarts after completion) |
| `seq` | Int | **monotonic ball counter** — the backbone of replay |
| `createdAt` | DateTime | |

### `Ball`
| Field | Type | Notes |
|---|---|---|
| `id` | String | PK |
| `matchId` → `Match` | String | FK, cascade delete |
| `seq` | Int | per‑match order |
| `cycle` / `innings` / `over` / `ballInOver` | Int | position |
| `legal` | Boolean | false = wide/no‑ball |
| `runs` / `extras` | Int | this delivery |
| `wicket` | Boolean, `wicketType` String? | dismissal |
| `batter` / `bowler` | String | |
| `commentary` | String? | filled async |
| — | | **`@@unique([matchId, seq])`**, `@@index([matchId, seq])` |

### `Prediction`
| Field | Type | Notes |
|---|---|---|
| `userId` → `User`, `matchId` → `Match` | String | FKs |
| `cycle` / `innings` / `over` | Int | target over |
| `bucket` | Int | `0`=0‑5, `1`=6‑10, `2`=11+ |
| `points` Int?, `scored` Boolean | | null until the over completes |
| — | | **`@@unique([userId, matchId, cycle, innings, over])`** — one pick per fan per over, enforced *by the DB* |

### `ChatMessage`
| Field | Type | Notes |
|---|---|---|
| `matchId` → `Match`, `userId` → `User` | String | FKs |
| `text` | String | |
| `createdAt` | DateTime | `@@index([matchId, createdAt])` |

---

## 3. Realtime protocol — "register‑then‑backfill"

The classic race is *read history* then *start listening*: a ball delivered between the two steps is
lost. We close it in [`server/src/realtime/hub.ts`](server/src/realtime/hub.ts):

1. **Register first** — the socket joins the match's client set immediately, so anything fanned out
   from that instant is buffered, never dropped.
2. **Backfill** — the hub queries the DB for balls with `seq > since` and sends them ascending.
3. **Flush** — buffered live messages are released, de‑duplicated by `type:seq`.

Because `seq` is one monotonic counter per match (atomic `increment` on the `Match` row), a client
just remembers its last applied `seq` and reconnects with `since=<lastSeq>`. Result: **no gaps, no
duplicates, correct order.**

---

## 4. Key trade‑offs

| Decision | Why | Cost we accept |
|---|---|---|
| **Native `ws`, not Socket.IO** | The contract specifies a plain `/ws` endpoint with raw JSON | No built‑in rooms/reconnect — we implement register‑then‑backfill ourselves |
| **`seq` counter on the match row** | One atomic increment yields an ordered, gap‑free feed + free replay | Every write contends on one row (fine at demo scale) |
| **Single service (API + WS + SPA)** | Trivial routing, always‑on demo, one free host | Scales vertically, not horizontally — until Redis (G1) is enabled |
| **Enum‑free schema** | Same schema on SQLite (dev) and Postgres (prod) | Role/status values validated in zod, not by the DB |
| **LLM behind a mock** | Demo is deterministic and keyless; a real key only upgrades quality | Mock output is less rich than a live model |
| **Compute‑then‑verify for "Ask"** | Every number is computed from stored data; the LLM only rephrases, and mismatches fall back to the deterministic answer | Slightly more code than "just prompt the model" |
| **Fire‑and‑forget commentary** | The ball is broadcast immediately; commentary arrives as a separate event | Clients may briefly show a ball before its commentary |

---

## 5. What breaks first at scale

Current single instance uses in‑process fan‑out (proven at 50 sockets, ~6 ms delivery). In rough
order of failure as load grows:

1. **Fan‑out from one process.** Fix: horizontal scale via **Redis pub/sub** — already wired, set `REDIS_URL` (G1).
2. **SQLite write lock.** Fix: **Postgres** (already the prod path).
3. **In‑memory rate‑limiter / chat state.** Fix: Redis‑backed token bucket + a single "tick" owner.
4. **Reconnect storms re‑reading history.** Fix: recent‑ball cache + a per‑match snapshot endpoint.
5. **DB connection pool exhaustion.** Fix: PgBouncer / read replicas; let the WS be the only live source.

---

## 6. Security

- Passwords hashed with **bcrypt**; sessions are stateless **JWT** bearer tokens.
- Role checks (`fan` / `admin`) are enforced **server‑side**, not just hidden in the UI.
- All HTTP input validated by **zod** at the boundary; invalid payloads get structured `400`s.
- No secrets in the repo — `.env` is gitignored; production secrets live in the host's env vars.

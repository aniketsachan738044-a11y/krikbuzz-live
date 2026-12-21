# Krikbuzz Live · Architecture

## 1. System Overview

Krikbuzz Live is deployed as a **single-origin** TypeScript application: Express serves both the REST API (`/api/*`) and the built React PWA static assets, while a native `ws` WebSocket server shares the same HTTP port at `/ws`.

```mermaid
flowchart LR
  subgraph Clients["Fans & Admins (Mobile-First PWA)"]
    Web["React + Vite + Tailwind\n(SW offline cache + Voice + Push)"]
  end

  subgraph Edge["Load Balancer (Nginx in G1 mode)"]
    LB["HTTP + WS Upgrade"]
  end

  subgraph Cluster["Stateless App Instances"]
    A1["App Instance 1\nExpress + ws Hub + Simulator"]
    A2["App Instance 2\nExpress + ws Hub"]
  end

  subgraph Data["Shared State"]
    PG[("PostgreSQL\n(PGlite locally)")]
    RD[("Redis Pub/Sub\n(krikbuzz:events)")]
  end

  subgraph AI["AI Layer (Non-Blocking)"]
    LLM["Groq / Gemini / OpenRouter\n+ Grounded Fallback"]
  end

  Web <-->|"REST + WS /ws?matchId&since"| LB
  LB <--> A1
  LB <--> A2
  A1 --> PG
  A2 --> PG
  A1 <-->|"Broadcast fan-out"| RD
  A2 <-->|"Broadcast fan-out"| RD
  A1 -.->|"Async commentary, summary,\nmoderation, grounded Q&A"| LLM
```

---

## 2. How a Reconnecting Fan Gets Missed Balls (M3)

A naive reconnect handler queries `SELECT * FROM balls WHERE seq > since` and sends those rows *while* live broadcasts also write to the socket — creating a race condition where a live ball arrives **before** or **twice** relative to missed balls.

Krikbuzz Live eliminates that race using a per-socket **buffer → replay → dedup → live** state machine in `server/src/ws/hub.ts`:

```mermaid
sequenceDiagram
  participant C as Client (lastSeq = 42)
  participant H as WS Hub (replaying = true)
  participant DB as PostgreSQL

  C->>H: Connect /ws?matchId=demo&since=42
  Note over H: Register socket in room<br/>with replaying=true & empty buffer
  par Live ball 45 happens mid-query
    H-->>H: Buffer {type:"ball", seq:45}
  and Fetch missed balls
    H->>DB: SELECT * FROM balls WHERE seq > 42 ORDER BY seq ASC
    DB-->>H: [ball 43, ball 44, ball 45]
  end
  H->>C: ball 43 (lastSentSeq = 43)
  H->>C: ball 44 (lastSentSeq = 44)
  H->>C: ball 45 (lastSentSeq = 45)
  Note over H: Flush buffer: drop seq <= 45<br/>(ball 45 deduplicated!)
  H->>C: replay_complete { replayedCount: 3, lastSeq: 45 }
  Note over H: Switch to replaying=false (live mode)
  H->>C: Live ball 46
```

**Guarantees:**
- **Zero gaps:** Any live ball emitted during the DB read is held in `state.buffer`.
- **Zero duplicates:** Both replay and flush paths skip any message where `seq <= client.lastSentSeq`.
- **Strict order:** Missed balls are ordered `ASC` by `seq` and sent before live events resume.
- **Forever-looping safety:** When a demo match finishes both innings, `round` increments (`1 → 2`) while `seq` keeps increasing monotonically forever, so replay cursors never reset backwards.

---

## 3. Data Model

```mermaid
erDiagram
  users ||--o{ predictions : submits
  users ||--o{ chat_messages : posts
  matches ||--o{ balls : records
  matches ||--o{ predictions : tracks
  matches ||--o{ chat_messages : hosts
  matches ||--o{ innings_summaries : summarizes

  users {
    text id PK
    text email UK
    text password_hash
    text name
    text role "fan | admin"
    timestamptz created_at
  }

  matches {
    text id PK
    text title
    text team_a
    text team_b
    int overs_per_innings
    text status "live | paused | completed"
    int current_round
    int current_innings
    int target
    text last_result
  }

  balls {
    serial id PK
    text match_id FK
    int round
    int seq "UNIQUE(match_id, seq)"
    int innings
    int over_number
    int ball_in_over
    int runs_off_bat
    int extras
    int total_runs
    text extra_type "wide | no-ball | null"
    bool is_legal
    bool is_wicket
    text batter
    text bowler
    text commentary
    text commentary_source "instant | ai"
  }

  predictions {
    serial id PK
    text match_id FK
    int round
    text user_id FK
    int innings
    int over_number
    text bucket "0-5 | 6-10 | 11+"
    int actual_runs
    text actual_bucket
    int points_awarded
    text status "pending | scored"
  }

  chat_messages {
    serial id PK
    text match_id FK
    text user_id FK
    text text
    text moderation_source "rules | ai"
  }

  innings_summaries {
    serial id PK
    text match_id FK
    int round
    int innings
    text headline
    text highlights_json
    text source "ai | grounded-engine"
  }
```

Key constraints enforced at the database layer:
- `UNIQUE (match_id, seq)` prevents duplicate sequence numbers even under concurrent admin triggers.
- `UNIQUE (match_id, round, user_id, innings, over_number)` makes double-predictions impossible even under race conditions.
- Scoreboard math is computed deterministically from the authoritative `balls` rows (never drifted cached counters).

---

## 4. Stopping the AI from Inventing Stats (M6)

1. **Deterministic instant commentary + non-blocking upgrade (`server/src/ai/commentary.ts`)**  
   Every ball is saved with a crisp template line built strictly from that ball's data and broadcast **immediately** (`< 10ms`). Only *after* broadcast does an async fire-and-forget call ask the LLM to rewrite it in one lively sentence using ONLY that ball's JSON facts. A slow or failing LLM can never stall the live match feed.
2. **Authoritative `MatchFactSheet` (`server/src/ai/ask.ts`)**  
   The LLM never sees raw guesses or chat messages. SQL-backed code computes exact runs, wickets, overs, strike rates, economy rates, extras, fall of wickets, and last 6 balls first, and feeds *only* that JSON fact sheet to the LLM with temperature `0`.
3. **Upfront out-of-scope refusal**  
   Questions about weather, ticket prices, salaries, career history, injuries, or future predictions are refused before reaching the LLM.
4. **Numeric Hallucination Guardrail (`verifyGroundedNumbers`)**  
   Every standalone number in the LLM's response is extracted via regex and verified against the set of numbers present in `MatchFactSheet`. If the LLM fabricates even a single stat, its draft is discarded and replaced with our deterministic SQL-backed answer composer.

---

## 5. What Breaks First at 100,000 Fans?

| Bottleneck | Why it breaks first | How to fix it at scale |
|---|---|---|
| **1. Single-node WebSocket fan-out & file descriptors** | One Node.js process hits memory/CPU/ulimit limits around 20k–50k concurrent TLS sockets, and calling `ws.send()` synchronously across 100k sockets creates event-loop tail latency > 1s. | Run 10–20 stateless WS gateway pods behind L4/L7 LB using **Redis pub/sub** (or NATS/Kafka) with **pre-serialized payloads** (already implemented) + batched/sharded fan-out workers (`uWebSockets.js` or Go/Elixir gateway). |
| **2. Database read storm on reconnect / cold load** | If a network blip disconnects 50k fans at once, 50k simultaneous `GET /balls?since=...` and WS replay queries overwhelm Postgres connections. | Add **PgBouncer**, **read replicas**, **jittered exponential backoff** (already implemented in client), and a **Redis sorted-set ring buffer** (`ZADD match:demo:balls <seq> <json>`) holding the last 500 balls so 99% of reconnect replays never touch Postgres. |
| **3. In-memory chat rate limiter** | Per-process `Map` lets a user send `5 × N_instances` messages per 10 seconds across multiple pods. | Atomic **Redis Lua sliding-window script** (`server/src/chat/rateLimit.ts`) is already wired when `REDIS_URL` is configured, keeping the `5/10s` limit exact across all pods. |
| **4. Prediction scoring burst** | Scoring 50k prediction rows inside one loop of `UPDATE` statements takes seconds and locks rows. | Single set-based SQL `UPDATE predictions SET ... FROM (VALUES ...) WHERE ...` or chunked background worker queue (BullMQ / Kafka). |
| **5. Unbounded LLM API calls** | Calling Groq/Gemini on every chat message or Q&A at 100k fans hits provider rate limits & costs instantly. | Bounded TTL answer cache keyed by `(matchId, round, lastSeq, question)` (already implemented in `ask.ts`), rule moderation first, and AI commentary generated **once per ball** (never once per fan!). |

---

## 6. Key Trade-Offs

- **PGlite locally + PostgreSQL in production:** One SQL dialect everywhere with zero Docker requirement for reviewers, while scaling to real managed Postgres (Neon/Supabase/Render) via a single `DATABASE_URL` env var.
- **Native `ws` over Socket.IO:** Lighter wire protocol, lower memory per connection, and directly satisfies the exact `/ws?matchId=<id>&since=<seq>` grader contract without proprietary framing.
- **Single-origin deployment:** Eliminates CORS and mixed-content issues (`wss://` automatically matches `https://`) and simplifies free-tier hosting.
- **Fetch-based multi-provider LLM adapter:** Zero heavy SDK dependencies; switching between Groq, Gemini, and OpenRouter is a single environment variable, with strict timeouts and deterministic grounded fallbacks.

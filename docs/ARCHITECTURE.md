# ChessMuse — System Architecture

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed; idea stage / pre-MVP |
| Budget | ₹0 incremental expenditure |
| Audience | Antigravity, developers, testers |
| References | PRD.md, MVP_SCOPE.md, SRS.md, DESIGN_SYSTEM.md, FRONTEND_PRD.md |

## 1. Purpose and boundaries

ChessMuse is a free-to-play responsive web platform for standard chess. The architecture supports local human play, browser-based AI, authenticated online matchmaking, private invitations, ratings, history, replay and basic moderation. Built-in tournaments, clubs, puzzles, advanced analysis and spectator features are later releases. No subscriptions, money games, wallets, payments or withdrawals are in scope. This document describes proposed architecture, not implemented infrastructure or measured capacity.

MVP_SCOPE controls feature scope, SRS controls behavior and FRONTEND_PRD controls presentation. Record inconsistencies rather than silently changing product requirements. Architecture decisions below are proposed until G0 technical checks pass.

## 2. Architectural drivers

- Authoritative online gameplay: the server owns legal moves, clocks, result and rating eligibility.
- Zero incremental cash cost: use free tiers only after checking terms, quotas and licensing. Never enable automatic paid upgrades.
- Simple operational model: one authoritative game service, no Redis, no microservice fleet, no Kubernetes initially.
- Durability: acknowledged moves and terminal results must survive browser refresh and service failures.
- Responsive gameplay: local games and Stockfish do not depend on server round trips.
- Security: deny unauthorized actions; never trust client clocks, identities, ratings or board snapshots.
- Evolvability: isolate transport, chess adjudication, persistence and UI to enable future expansion without rewriting core game behavior.

## 3. System context

```mermaid
flowchart TD
    U[Player browser] --> W[Web frontend]
    W --> A[Supabase Auth]
    W --> L[Local chess controller]
    L --> E[Stockfish Web Worker]
    W -->|HTTPS REST| S[Express game service]
    W <-->|Socket.IO over TLS| S
    S -->|Verify access token| A
    S -->|Transactional operations| D[(Supabase PostgreSQL)]
    M[Moderator browser] -->|Authorized requests| S
```

The frontend hosts the UI and engine assets. The game service is the sole writer of competitive game state. Supabase provides identity and persistence. The browser may read deliberately exposed data under RLS, but all authoritative mutations go through the game service. A moderator uses the same authenticated service with additional permissions. Local games and bot games never produce competitive rating events.

## 4. Container and module architecture

| Container/module | Responsibility | Prohibited responsibility |
|---|---|---|
| Web application | Navigation, board, input, session, online state projection | Deciding online match results |
| Local chess controller | Local rules, optional clocks, restart, move history | Writing online ratings |
| Engine worker | UCI search, bot difficulty, cancellation | Accessing account secrets or online game state |
| REST controller | HTTP validation, auth, read APIs, moderation | Direct unvalidated DB writes |
| Socket gateway | Connection authentication, event parsing, delivery | Authoritative chess rules inside event handlers |
| Matchmaking service | Queue membership, pairing and cancellation | Fake player or bot injection |
| Invitation service | Private room creation, expiry, redemption | Trusting invite token as user identity |
| Game coordinator | Serialized commands, lifecycle, clock decisions | Accepting client FEN or elapsed time |
| Chess rules adapter | Legal moves, notation, repetition and adjudication | Network transport and UI |
| Persistence adapter | Durable moves, state, result transactions | Independent game decisions |
| Rating service | Eligibility, Elo computation and atomic updates | Rating local, bot, casual or aborted games |
| Moderation service | Reports, bans, auditable actions | Automatic guilt based only on engine similarity |

Use dependency injection for clock, repository and engine interfaces in tests. Keep module dependencies one-directional. Transport calls application services; domain logic must not depend on Express, Socket.IO or Supabase clients.

## 5. Proposed repository layout

```text
ChessMuse/
  apps/
    web/                 # Next.js responsive UI
      src/
        app/             # logical routes or static route shells
        components/      # reusable UI and chessboard
        features/        # auth, local, bot, online, profile, admin
        lib/             # API client, socket client, browser adapters
      public/engine/     # licensed Stockfish distribution and notices
    server/
      src/
        http/
        realtime/
        modules/
          auth/
          matchmaking/
          invitations/
          games/
          ratings/
          moderation/
        infrastructure/
        config/
  packages/
    contracts/           # runtime schemas and public TS types
    chess-domain/        # rules adapter and pure game helpers
  supabase/
    migrations/
    tests/
  docs/
  AGENTS.md
  PROGRESS.md
  README.md
  .env.example
  .gitignore
```

A single npm workspace is proposed. Keep one lockfile and pin compatible versions after a build spike. Avoid adding monorepo orchestration tools unless necessary. Never place server secrets inside shared browser-importable packages. Database migrations remain version-controlled; generated artifacts and local secrets are ignored.

## 6. Frontend architecture

Next.js and TypeScript are proposed; Tailwind and shadcn/ui follow DESIGN_SYSTEM.md. React Chessboard renders board positions and sends move intents. A chess.js adapter handles local validation and optional online destination hints. Online acceptance always comes from the service.

Separate state into session, preferences, route-local UI, local game state and server game projection. Use an explicit reducer/state machine for live games. Avoid duplicating authoritative state in unrelated stores. Cache public data cautiously; refresh rating/history following result confirmation. Do not cache private responses in shared caches. Clear private state on sign-out.

Local play can work after assets are loaded, even without an active connection. Full offline installation/PWA behavior is not promised by MVP. The engine runs in a worker, not the UI thread. Mobile browsers may throttle background timers: local clock policy must account for elapsed time and online clocks remain independent of browser scheduling.

Frontend must render loading, empty, queueing, reconnecting, stale, terminal and error states explicitly. Disable conflicting actions while a command is pending. Use original artwork or licensed chess pieces; do not copy competitor branding.

## 7. Authentication and trust boundaries

1. User authenticates using an enabled Supabase Auth method. Email/password or approved OAuth options require quota and configuration checks.
2. Browser obtains an access token through the supported SDK session mechanism.
3. REST requests carry a bearer token; Socket.IO handshake carries the token through auth data, not a URL query string.
4. Server verifies token signature/issuer/audience/expiry with the configured provider verification mechanism; derive identity from verified claims, not request userId.
5. Server checks profile status, ban restrictions, object ownership and relevant role on sensitive operations. Refresh/re-authenticate expired connections; reject expired or revoked sessions according to documented policy.
6. Database public access uses least privilege and RLS. Server credentials remain server-only; privileged service-role access bypasses RLS and therefore demands application-level authorization and restricted operational access.

A private room token authorizes discovery/redemption only under invitation policy; it does not grant access to another player's account. Use cryptographically random tokens, bounded expiry and stored hashes where practical. Do not expose token values in analytics, logs or referrers. Never use CORS or Socket.IO room membership as the sole authorization check.

## 8. Multiplayer transport contract

REST is used for persistent resources, profiles, history, leaderboards, reports and administrative operations. Socket.IO is used for queue updates, game commands, live snapshots and reconnection. Exact payloads will be finalized in API_SPECIFICATION.md and SOCKET_EVENTS.md; these names are provisional.

| Event | Direction | Purpose |
|---|---|---|
| queue:join | Client → server | Enter eligible queue |
| queue:cancel | Client → server | Cancel matching request |
| queue:status | Server → client | Current queue outcome |
| game:matched | Server → client | Authorized game allocation |
| game:move | Client → server | Submit move intent |
| game:snapshot | Server → client | Authoritative state |
| game:resume | Client → server | Reconnect and request state |
| game:resign | Client → server | Request resignation |
| game:draw_offer | Client → server | Offer draw |
| game:draw_response | Client → server | Accept or reject valid offer |
| game:rematch | Bidirectional | Mutual new game request |

Each mutation has a unique command ID and where relevant an expected sequence/version. Payload schemas enforce type, length and enum bounds. Acknowledgements distinguish accepted, rejected, stale, unavailable and retryable outcomes. Never assume Socket.IO delivery alone is exactly-once; application-level deduplication and resynchronization are mandatory.

Example proposed move intent:

```json
{"gameId":"uuid","commandId":"uuid","expectedSeq":12,"from":"e2","to":"e4","promotion":null}
```

Example snapshot fields: gameId, sequence, status, players/colors, FEN, move history or history cursor, whiteRemainingMs, blackRemainingMs, runningColor, serverTime, result and resultReason. A snapshot may omit private metadata. A client discards old sequence updates; missing or conflicting sequence triggers full authorized resync. Server broadcasts only after durable commit.

## 9. Authoritative game transaction

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as Game coordinator
    participant R as Rules/clock adapter
    participant D as PostgreSQL
    B->>G: Move intent + command ID + expected sequence
    G->>G: Authenticate, authorize, serialize
    G->>R: Check clock, turn and legal move
    R-->>G: Candidate next state or rejection
    G->>D: Atomic append move and update state
    D-->>G: Commit or failure
    G-->>B: Acknowledge committed result
    G-->>B: Broadcast authoritative snapshot
```

Process per-game commands through a serialized queue or mutex. Capture server receipt time independently of client timestamps. Check terminal state, command deduplication, sequence, player color and legal move. Calculate elapsed time with a monotonic clock, reject a move when the applicable clock has expired under the approved policy, then compute increment and candidate state. Persist state/version/move and command outcome atomically. If the move ends the game, finalize result and rating updates in the same transaction or a durable idempotent finalization workflow with explicit pending status; the SRS requires transactional result/rating finalization. Prefer the single transaction for MVP. Only committed changes become visible. A lost acknowledgement can be retried with the same command ID and returns the durable outcome.

For Supabase, multi-table atomic mutations require a correctly scoped PostgreSQL function/RPC or server-side SQL transaction; sequential REST requests are not a transaction. Restrict execution permissions and test rollback, duplicate commands, cross-game concurrency and compare-and-set failures.

Never use FEN alone to determine threefold repetition. Retain complete move history and relevant position keys, including side to move, castling rights and legally available en passant. Library helpers must be checked against declared draw/timeout rules. GAME_STATE.md will specify exact policies, including dead positions and possible-mate timeout exceptions. Rated play is blocked if adjudication cannot be made correct.

## 10. Clocks, reconnect and process failure

- Store remaining time at last transition, active side, durable timing anchor and time-control settings. Use monotonic elapsed time within a running process; durable wall-clock anchors support diagnostics and controlled recovery, not blind continuation.
- Client display interpolates from server snapshot and a local monotonic anchor. It is informational; displayed zero does not itself declare a winner.
- Disconnect does not pause rated clocks. Reconnect requires a valid identity and authorized game membership; return latest durable state and remaining time.
- Run server deadline scheduling plus checks on incoming commands. Delayed callbacks cannot extend accepted time; serialize timeout decisions with moves and terminal actions. Exact tie/receipt precedence is a pending GAME_STATE decision.
- On restart, rebuild only when time reconstruction is demonstrably reliable. Otherwise atomically mark interrupted active games aborted without rating effects, consistent with SRS-055. Do not fabricate timeout winners.
- If persistence is unavailable, stop unsafe mutations, emit degraded state and retry only with bounded backoff. On uncertain transaction outcome, query command ID before attempting another commit.
- Pre-game reservations and invitations need expiry; losing a connection is not itself a game result.

## 11. Matchmaking and private rooms

Start with a single public Rapid 10+0 queue; support Bullet 1+0 and Blitz 3+2 configurations but expose additional public pools only after testing and sufficient demand. Use FIFO within an approved rating compatibility window that may widen after waiting. Exact thresholds are pending MATCHMAKING.md. Do not promise a ten-second match when no opponent exists.

Queue is in memory for MVP. Maintain one active queue/reservation per eligible player. Serialize join, cancel, pairing and disconnect. Reserve both seats before creating a game, commit the game before emitting matched, and clear reservations on failure. Queue entries lost on service restart are reported as interrupted and require explicit rejoin. Never silently replace a human opponent with a bot. Offer a clearly labeled bot option outside the human queue.

Private invitations are persisted with creator, settings, status, expiry and redemption record. Consume an invitation transactionally; concurrent joins cannot allocate two opponents. Private games are casual by default, with no rating changes unless a separately approved eligibility policy exists. Mutual rematch creates a new game ID; original record stays immutable.

## 12. Persistence design

The full physical schema and migrations belong in DATABASE_SCHEMA.md. The following are logical entities, not final SQL.

| Entity | Primary invariants |
|---|---|
| Profile | One per auth identity; unique normalized handle; no client role/rating writes |
| Game | Two distinct player IDs; unique colors; valid lifecycle and sequence |
| Move | Unique game/sequence and game/command ID; append-only accepted moves |
| Game command | Unique game/command ID; stored actor and outcome for deduplication |
| Invitation | Unique token hash; atomic redemption and expiration |
| Rating | Unique player/category; versioned updates |
| Rating event | Unique game/player/category; eligible terminal game only |
| Report | Reporter, target, reason, lifecycle and restricted visibility |
| Moderation audit | Actor, action, target, reason and timestamp; restricted writes |
| Preferences | Owner-only updates for approved display settings |

Use foreign keys, uniqueness, check constraints, indexes for user history and leaderboard queries, and transaction isolation/locking appropriate to game and rating races. Lock rating rows in deterministic player-ID order to reduce deadlocks. Retry serialization/deadlock errors safely with bounded attempts. Store UTC timestamps and integer milliseconds. Separate public profile projections from private account data. Paginate history and leaderboards; never export email or moderation evidence in public responses.

RLS tests must cover anonymous, player A, player B and moderator identities. Explicitly revoke unauthorized insert/update/delete and RPC execution. Database migration changes require reviewed scripts, rollback/recovery plans and test data isolated from real users.

## 13. AI engine architecture

```mermaid
flowchart LR
  UI[Bot game controller] -->|FEN or move history, search limits| W[Web Worker]
  W -->|UCI commands| E[Stockfish WASM]
  E -->|bestmove / info| W
  W -->|request ID and result| UI
```

Use a licensed Stockfish browser distribution with a single-thread fallback. Multi-threaded WASM may require cross-origin isolation and compatible assets; verify browser and hosting headers before enabling it. Initialize with UCI handshake, use bounded search time/depth and supported strength settings, cancel previous searches on restart/exit, and ignore stale results using search IDs. Validate returned moves against current local position. If worker fails or returns invalid output, show retry/exit rather than inventing a move.

Bot levels are approximate and require calibration; no claimed official Elo. Limit CPU/memory use on phones, suspend unnecessary searches, and never use paid LLM APIs. Post-game analysis is P1; regional-language AI coaching is P2. GPL obligations for distributed Stockfish binaries, corresponding source and notices must be reviewed and met before public deployment.

## 14. Rating, moderation and fair play

Initial separate time-category Elo ratings of 1200 and K=32 are proposed, not final. Update only eligible rated human results. Casual/private by default, local, bot and aborted games do not update ratings. Finalize both player rating changes and result atomically and exactly once; leaderboard reads committed data. Define rounding, eligibility, provisional games and tie-break policy in RATING_SYSTEM.md.

Basic fair play includes server move validation, bounded commands, rate limits, duplicate-account abuse signals where lawful, reports and manual moderation. Engine assistance cannot be perfectly detected. Do not automatically ban on a single statistical signal or claim cheat-proof gameplay. No intrusive device fingerprinting, camera monitoring or collection of unrelated personal data by default. Audit moderation actions and provide a review/appeal route.

## 15. Deployment and zero-budget strategy

| Component | Proposed option | G0 verification |
|---|---|---|
| Web | Cloudflare Pages static export or compatible free runtime | Dynamic routes, asset headers, auth callbacks, terms and limits |
| Game service | Render free service | WebSocket support, sleep/restart behavior, memory and monthly limits |
| Auth/database | Supabase free plan | Auth email quotas, DB limits, backups, connection limits and inactivity policy |
| Repository | GitHub free | Actions/storage quotas, repository access and secrets |
| AI | Browser Stockfish | Distribution license, WASM loading and mobile memory |

These are candidate services, not verified current entitlements. Local development must work without public paid infrastructure. Next.js static export does not automatically support arbitrary dynamic IDs such as /game/[id]; test static shell plus query-based routing or a compatible free runtime. Preserve logical route behavior and document any route changes. Do not deploy server-only Next.js features to static hosting. Verify refresh/deep link and OAuth redirect behavior.

Use HTTPS/WSS, explicit allowed origins, environment-specific config, health/readiness endpoints and separate development/test/production credentials where free limits permit. Avoid abusive keep-alive traffic to bypass provider sleep rules. Cold starts and interrupted games are visible limitations. Enforce a configurable concurrency cap; reject excess new matches gracefully instead of compromising active ones. If free tiers no longer suffice, reduce capacity or pause public enrollment rather than incur charges.

Example configuration names (placeholders only):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_GAME_API_URL=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
ALLOWED_ORIGINS=
PORT=3001
MAX_ACTIVE_GAMES=20
```

Public keys are not privileged secrets. Never use NEXT_PUBLIC_ for service credentials. Choose database connection mode after transaction and connection-pool testing; do not require unused credentials. Document actual variables in .env.example.

## 16. Observability, capacity and failure modes

Initial test target: 20 simultaneous games / 40 players and p95 move acknowledgement under 500 ms on a warm service, measured end-to-end including persistence. These are not guaranteed capacities. Record queue wait, active games, commit latency, rejected commands, reconnect frequency, worker failures and provider quota usage. Use structured logs with correlation IDs, bounded retention and no tokens/passwords or unnecessary personal data. Health endpoints expose minimal information.

| Failure | Expected response |
|---|---|
| Invalid/expired token | Deny command; request reauthentication |
| Duplicate move | Return previous durable outcome without new move |
| Out-of-order snapshot | Ignore old state or request current snapshot |
| Browser offline | Reconnect banner; authoritative clock continues |
| DB commit failure | No acknowledged move; degraded service |
| Service crash | Recover only if safe; otherwise abort without ratings |
| Engine failure | Retry/exit bot match; no competitive impact |
| Free quota reached | Restrict new activity; no paid upgrade |
| Unauthorized report/admin request | Reject and audit safely |

Export permitted data and migration history within free quota; test restoration on isolated data. Do not promise point-in-time recovery or high availability absent provider support. Operational procedures and retention policy require review before public beta.

## 17. Verification and release gates

| Gate | Architecture evidence required |
|---|---|
| G0 | Workspace builds; dependency/license inventory; hosting and auth spikes; no paid services |
| G1 | Accessible frontend and local rule tests; correct orientation and promotions |
| G2 | Worker lifecycle tests; mobile compatibility; bounded search and stale-result handling |
| G3 | Two-browser online tests; queue races; command dedupe; transactional rollback; timeout/reconnect/crash tests |
| G4 | Invitation redemption race; atomic rating updates; authorized history/replay; immutable terminal results |
| G5 | RLS/role tests, abuse tests, load and quota tests, restoration drill, production smoke test |

Use deterministic clocks and fixed chess fixtures in unit tests; real PostgreSQL transactions for persistence tests and two independent sessions for live game tests. Explicitly test castle through check, en passant exposing king, all promotion choices, repeated positions with differing rights, draw policy and timeout possible-mate cases. Verify concurrent finalization and lost acknowledgement. P0 defects block release. Record evidence and measured values in PROGRESS.md, not invented pass results.

## 18. Architecture decision log and open questions

| ID | Proposed decision | Status / consequence |
|---|---|---|
| ADR-01 | Single authoritative Node service | Proposed; simpler, no high availability |
| ADR-02 | In-memory matchmaking | Proposed; queues lost on restart |
| ADR-03 | PostgreSQL durable game mutations | Required by SRS; transactional mechanism to test |
| ADR-04 | Browser Stockfish | Proposed; licensing and mobile verification pending |
| ADR-05 | Free hosting only | Required; current provider limits not verified |
| ADR-06 | Static frontend or compatible free runtime | Open; deep link and auth spike required |
| ADR-07 | Private matches casual by default | Proposed; final rating eligibility pending |
| ADR-08 | Unsafe restart aborts games | Required fallback; precise clock recovery pending |
| ADR-09 | Shared contracts and pure domain adapters | Proposed; prevents UI/server drift |
| ADR-10 | No Redis, payments or paid APIs | Required for MVP budget and scope |

Open decisions: package versions, deployment runtime, authentication method and email limits, exact database transaction implementation, draw and clock adjudication, rating parameters, matchmaking widening, supported browsers and privacy retention. Resolve in follow-on documents and technical spikes. Do not implement future tournament systems merely because the architecture can later accommodate them.

## 19. Antigravity execution instructions

Read all preceding requirements before coding. Start with G0 compatibility checks and document outcomes. Implement a minimal vertical slice, verify it, then expand in gate order. Never trust client-provided authoritative data, fake players or statistics, silently bypass failed writes, expose secrets or enable paid services. Keep the game domain independent of transport. Use versioned migrations, runtime validation and reproducible tests. Update PROGRESS.md with actual evidence and note unresolved architectural decisions. Do not mark this proposed document as proof of a working system.

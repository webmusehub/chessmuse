# ChessMuse — Software Requirements Specification (SRS)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed; idea stage / pre-MVP |
| Owner | Founder / product owner |
| References | PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md (v1.0) |
| Budget | ₹0 incremental cash expenditure |
| Audience | Antigravity, developers, testers and product owner |

## 1. Purpose and scope

This SRS specifies observable software behavior for the first public beta of ChessMuse, a responsive, free-to-play standard chess platform. It translates product requirements into testable system requirements. It is not an implementation report. No product, performance measurements or customer traction are claimed.

The MVP includes local two-player chess, clearly labelled computer opponents, authenticated human matchmaking, private invitations, ratings, profiles, history, replay and basic moderation. Built-in tournaments, college leagues, puzzles, advanced analysis, spectating and AI coaching are later releases. No deposits, payment processing, subscriptions, wagering or player-funded prizes are authorized.

The PRD defines the product vision; MVP_SCOPE defines release boundaries; this SRS specifies behavior within those boundaries. If a conflict arises, record it and request a product decision instead of silently expanding scope. SHALL denotes mandatory P0 behavior; SHOULD denotes a target that requires documented exceptions; MAY denotes optional behavior. All targets are unverified until tested.

## 2. System context and boundaries

- Browser client: responsive interface, chessboard, authentication session, local games, browser Stockfish worker, online state projection and replay.
- Authoritative game service: authenticated connections, queues, invitations, legal move checking, clocks, game state transitions and result finalization.
- Persistence/authentication: Supabase PostgreSQL and Supabase Auth proposed; sensitive writes through authorized server operations; RLS for exposed data.
- Proposed technologies: Next.js, TypeScript, Tailwind CSS, chess.js, React Chessboard, Node.js, Express and Socket.IO. Free deployment compatibility, library versions and licenses must be verified at G0.
- Initial deployment: single game service instance, in-memory matchmaking queue; persistent game records and moves. No Redis or distributed orchestration required. Never deploy multiple independent authoritative instances without ownership coordination.
- External boundaries: identity provider, network, browser storage and hosting free quotas. Failure of these dependencies must produce truthful error states.

## 3. Actors and permissions

| Actor | Permitted scope |
|---|---|
| Guest | Public pages; local and bot games on device; approved public profiles and leaderboard |
| Player | Own profile/preferences, online queues, invitations, own games/history, reports |
| Moderator | Assigned reports and permitted sanctions, with reasons and audit trail |
| Administrator | Role assignments and platform moderation according to least privilege |
| Organizer | Future role only; no tournament-management authority in P0 |
| Game service | Server-owned game mutations, ratings and authoritative outcome writes |

All access defaults to denied unless explicitly granted. UI visibility is never authorization. Guests' local games do not create public statistics. Live games are accessible only to their participants and narrowly authorized staff where needed. Public profile fields must be explicitly allowlisted.

## 4. Functional requirements

Each requirement below is mandatory for P0 unless marked conditional. Requirement identifiers are SRS-specific; the final traceability section maps them to PRD/MVP modules.

### 4.1 Public interface, authentication and profiles

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-001 | Public landing shall explain four play modes and free access without false usage claims. | Guest loads page and navigates to local/bot mode. |
| SRS-002 | Auth shall use configured Supabase-supported sign-in and registration methods. | Valid and invalid credentials, expired session and provider failure tested. |
| SRS-003 | Protected routes and sockets shall verify authenticated identity; no client-supplied user ID grants access. | Forged token/identity and unauthenticated online attempts fail. |
| SRS-004 | Onboarding shall require a unique normalized handle; server and database enforce uniqueness. | Concurrent duplicate handle requests result in one success. |
| SRS-005 | Sign-out shall clear local private state and disconnect authenticated sockets; server shall validate later actions independently. | Another user on same browser cannot access previous private data. |
| SRS-006 | Profile editing shall allow only approved fields and validated preferences. | Attempt to edit rating, role or another user's profile is rejected. |
| SRS-007 | Recovery, email verification and OAuth shall be offered only if configured and tested within free quotas. | Enabled flows work; unavailable flows are not shown as functional. |
| SRS-008 | Public profiles shall expose only allowlisted fields and actual statistics. | Email, private identity data and moderator notes are absent. |

### 4.2 Board and standard chess rules

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-010 | Board shall render 64 squares, correct starting position and coordinates; support flipping orientation. | White queen d1, black queen d8, h1 light; flipped coordinates correct. |
| SRS-011 | Support click/tap selection and legal destinations; drag is optional and not the only control. | Keyboard/touch user can complete a legal move. |
| SRS-012 | Rules engine shall enforce piece movement, captures, turn order and king safety. | Pinned pieces, blocked sliders, self-check and illegal king moves rejected. |
| SRS-013 | Castling and en passant shall respect full history and legal conditions. | Castling through check, expired en passant and missing rook rejected. |
| SRS-014 | Promotion shall require a choice of queen, rook, bishop or knight. | All four promotions tested, including capture promotion. |
| SRS-015 | Detect checkmate, stalemate and supported draw conditions; stop terminal games. | Correct result and no subsequent accepted move. |
| SRS-016 | Store UCI-compatible moves and SAN derived from the rules engine; preserve starting FEN and complete move sequence. | Replay reaches identical final position. |
| SRS-017 | Draw and timeout policy shall explicitly define claimable repetition/50-move draws, automatic fivefold/75-move draws, dead positions and possible-mate timeout exceptions. | Reviewed fixtures cover policy and library differences before rated release. |

Rules adjudication is a release blocker: a library's generic draw predicate or insufficient-material check must not be treated as a complete substitute for the declared rules. Where a rule cannot yet be correctly implemented, rated launch remains blocked rather than inventing an outcome. Exact repetition keys must account for side to move, castling rights and legally available en passant. The game-state document will define the final adjudication policy.

### 4.3 Local chess and computer opponents

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-020 | Two local human players shall play on one device without an account. | Complete local game without server calls after required assets load. |
| SRS-021 | Local mode shall support restart and optional clocks; no competitive ratings. | Restart clears state and any previous timers. |
| SRS-022 | Bot mode shall use browser Stockfish in a Web Worker or equivalent isolated execution. | UI remains responsive during calculation. |
| SRS-023 | Offer at least three labelled difficulty presets, not claimed calibrated Elo. | Each preset produces legal moves within configured resource bounds. |
| SRS-024 | Bot responses shall be validated against current game state; stale worker results ignored. | Restart or navigation during search cannot apply an old move. |
| SRS-025 | Worker failure shall show retry or exit; never silently substitute a human opponent. | Simulated worker failure does not corrupt state. |
| SRS-026 | Guest local/bot games shall remain on device; no online rating updates. | Database inspection confirms no competitive result event. |

### 4.4 Online matchmaking and private invitations

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-030 | Only eligible signed-in players may enter a queue; one active queue/game seat per account. | Multiple tabs and duplicate requests cannot create duplicate matches. |
| SRS-031 | Matchmaking shall select two distinct compatible human accounts; initial public queue Rapid 10+0 proposed. | Two separate sessions get one shared game; no self-match. |
| SRS-032 | Queue cancellation, pairing and disconnect shall be serialized. | Race tests produce deterministic outcomes and no orphan seats. |
| SRS-033 | Queue status shall show actual waiting state; no fake population or disguised bots. | Empty queue offers cancel and optional labelled bot play. |
| SRS-034 | Private rooms shall use unpredictable expiring invitation tokens, with revocation and bounded join attempts. | Expired, revoked, guessed and already-used tokens rejected. |
| SRS-035 | Invitation join shall atomically reserve one opponent seat; private games casual by default. | Two simultaneous joiners cannot both occupy the seat. |
| SRS-036 | Suspended accounts cannot queue or join invitations. | Direct API and socket attempts denied. |

### 4.5 Authoritative online gameplay

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-040 | Server shall own players, colors, position, turn, sequence, clocks and result. | Client-crafted board or clock data cannot change authoritative state. |
| SRS-041 | Move commands shall carry game ID, expected sequence, unique command ID, source/destination and promotion if required. | Malformed or unauthorized commands rejected safely. |
| SRS-042 | Server shall validate membership, turn, state, remaining time and legality before accepting moves. | Forged, illegal, out-of-turn and post-terminal moves rejected. |
| SRS-043 | Mutations per game shall be serialized; accepted move and sequence persisted before acknowledgement/broadcast. | Database failure cannot produce a confirmed unpersisted move. |
| SRS-044 | Duplicate command retries shall not apply a move twice; stale commands return a safe conflict/resync response. | Retransmission and stale sequence tests pass. |
| SRS-045 | Server shall broadcast authoritative snapshots or versioned updates to both participants. | Both clients converge on same FEN, sequence and result. |
| SRS-046 | Draw offer, acceptance, rejection, resignation and mutual rematch shall be explicit authenticated actions. | Unauthorized accept, duplicate resign and late action tested. |
| SRS-047 | No online undo. Rematch creates a separate game after both players consent. | Original history and result remain immutable. |
| SRS-048 | Terminal result shall finalize exactly once, with reason and result timestamp. | Simultaneous checkmate, resignation and timeout races cannot double-finalize. |

### 4.6 Clocks, connection loss and recovery

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-050 | Support tested Bullet 1+0, Blitz 3+2 and Rapid 10+0 configurations; enable public queues selectively. | Each configuration initializes correctly and applies increment only after accepted moves. |
| SRS-051 | Server shall calculate elapsed time using a monotonic clock while process is running; client display is an estimate. | Altering browser clock cannot gain time. |
| SRS-052 | Timeout and move receipt shall be ordered deterministically at server boundary. | Just-before and at/after-deadline tests follow documented policy. |
| SRS-053 | Disconnect shall not pause rated clocks; a valid reconnect restores authoritative state. | Disconnect and reconnect on a separate authenticated session tested. |
| SRS-054 | Network delays shall not grant an unbounded advantage; no client timestamp determines authoritative acceptance. | Delayed/reordered packets cannot reset clocks. |
| SRS-055 | On restart, recover from durable state only where clock reconstruction is reliable; otherwise mark interrupted/aborted without ratings. | Forced process crash and recovery tested; no fabricated winner. |
| SRS-056 | Persistence failure shall halt unsafe mutations and report degraded service. | Failed write cannot silently advance game state or change rating. |

### 4.7 Rating, history and replay

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-060 | Maintain separate rating categories by rated time control; starting 1200 and K=32 are proposed defaults awaiting rating specification. | Rating fixture tests match approved formula and rounding policy. |
| SRS-061 | Only eligible rated human games update rating; casual, local, bot and aborted games do not. | All excluded game types leave ratings unchanged. |
| SRS-062 | Result and rating events shall be transactionally finalized and idempotent. | Concurrent finalization produces one result and one event per eligible player. |
| SRS-063 | Concurrent rating updates for one player shall use locks or equivalent safe atomic operations. | Parallel result processing does not lose updates. |
| SRS-064 | Leaderboard shall use real eligible ratings and deterministic tie-breaks, with pagination. | Empty data shows an empty state; no sample players in production. |
| SRS-065 | History shall expose only authorized games, with bounded pagination. | Cross-account private history access rejected. |
| SRS-066 | Completed-game replay and PGN export shall preserve actual moves and result. | Import/replay fixture reproduces final position and result. |

### 4.8 Moderation and safety

| ID | Requirement | Acceptance evidence |
|---|---|---|
| SRS-070 | Players shall report a game/player using approved categories and bounded descriptions. | Valid report is persisted; spam and unauthorized access rejected. |
| SRS-071 | Moderators shall review reports and apply only permitted sanctions with recorded reasons. | Moderator cannot elevate own role or access unrelated private data. |
| SRS-072 | Sanctions and role changes shall produce append-only logical audit records. | Ordinary accounts cannot modify audit entries. |
| SRS-073 | Suspension shall block further competitive actions; active-match handling must follow reviewed moderation policy. | Suspended player's new queue/join requests fail. |
| SRS-074 | Publish appeal contact and fair-play rules; anomaly signals alone shall not be treated as conclusive cheating proof. | Moderator workflow records evidence and review outcome. |
| SRS-075 | No public chat, intrusive device scanning or covert monitoring in P0. | Release inspection confirms excluded components absent. |

## 5. State and data invariants

Proposed lifecycle: QUEUED (queue entity) → MATCHED (reservation) → ACTIVE (game entity) → COMPLETED or ABORTED. Private invitations have independent OPEN, JOINED, REVOKED and EXPIRED states. Exact enum names and transitions will be fixed in GAME_STATE.md. A disconnected participant is a connection condition, not automatically a terminal game state.

- A game has exactly two distinct authenticated participants for online mode, one per color.
- Every accepted move advances its sequence once. The move log and authoritative state must agree.
- A terminal game is immutable except for separately audited administrative metadata or approved correction records; never silently rewrite game history.
- Clocks cannot be negative in presented state; elapsed time and increments follow the authoritative policy.
- Rating events reference a completed eligible game and a unique player/category combination.
- User-visible status must distinguish waiting, connecting, active, reconnecting, finished and interrupted.
- No payment or cash balance entities are required or authorized.

## 6. Logical data requirements

| Entity | Required information / constraints |
|---|---|
| Profile | Auth ID, normalized unique handle, approved public fields, preferences, status, timestamps |
| Game | ID, participants/colors, mode, rated flag, time control, starting/current position, sequence, clocks, status, result/reason, timestamps |
| Move | Game ID, unique sequence, actor, UCI, SAN, accepted time, command ID, clock snapshot; append-only through service |
| Invitation | Token hash, owner, configuration, expiry, state, joined account; raw token not logged |
| Rating | Player, category, rating, game count, version; unique player/category |
| Rating event | Game, player, before/after rating, category, timestamp; unique game/player/category |
| Report | Reporter, subject/game, category, description, status, review metadata |
| Sanction / audit | Authorized actor, target, action, reason, effective period, timestamps |

Physical schema, indexes, SQL migrations, retention and deletion rules belong to DATABASE_SCHEMA.md and privacy documentation. Store timestamps in UTC; display local time as appropriate. Use foreign keys, unique constraints and validated enums. Do not store passwords in application tables. Sensitive writes must not rely solely on frontend checks.

## 7. Interface requirements

HTTP interfaces shall use authenticated requests where needed, explicit input schemas, bounded payloads, safe error messages, pagination and consistent status semantics. Socket.IO interfaces shall authenticate the connection and re-check authorization on each sensitive action. Proposed events: queue:join, queue:cancel, queue:status, game:matched, game:move, game:snapshot, game:resign, game:draw_offer, game:draw_response, game:rematch and game:resume. These names are provisional; API_SPECIFICATION.md and SOCKET_EVENTS.md will define final contracts.

Every mutating command needs a structured acknowledgement indicating success, rejection or resync requirement. Clients must tolerate duplicates, reconnects and out-of-order state updates. No secrets, stack traces or private opponent data in public errors. HTTP and WebSocket endpoints must be reachable over HTTPS/WSS in deployment. CORS is not a substitute for authentication.

## 8. Non-functional requirements and verification

| ID | Requirement | Verification |
|---|---|---|
| SRS-N01 | Responsive layout at widths 360px and above; core game controls usable without horizontal overflow. | Test 360, 768 and 1440px representative viewports. |
| SRS-N02 | Keyboard-operable core controls, visible focus, meaningful labels, non-color-only status; target WCAG 2.2 AA where applicable. | Manual keyboard and screen-reader checks plus automated accessibility scan. |
| SRS-N03 | Target p95 move acknowledgement under 500 ms on warm server under representative regional network conditions. | Record client-to-ack timing, sample size, failures and environment; cold starts separately. |
| SRS-N04 | Initial capacity target: 20 concurrent games (40 players) within free limits. | Controlled load test, record memory/CPU, database use, errors and latency; lower launch cap if needed. |
| SRS-N05 | No accepted illegal moves, unauthorized mutations or duplicate final results in release tests. | Rule fixtures, concurrency tests and security negatives pass. |
| SRS-N06 | HTTPS/WSS, least privilege, input validation, rate limiting and origin controls. | Deployment and abuse tests, dependency review. |
| SRS-N07 | RLS on exposed data; server-only privileged keys; no secrets in logs or repository. | RLS tests with two users, guest and moderator; secret scan. |
| SRS-N08 | Minimize personal data and support documented deletion/retention workflow. | Privacy review, deletion/anonymization test with game integrity preserved. |
| SRS-N09 | Structured logs for errors, transitions and quota usage; redact tokens, invitation secrets and unnecessary personal data. | Log review and failure injection. |
| SRS-N10 | Document outage behavior, free-tier backup/export limitations and recovery procedure. | Restore test using non-production data and service restart drill. |
| SRS-N11 | Zero incremental expenditure; no paid API, paid domain or automatic upgrade. | Verify account settings, provider terms, quotas and deployment before public beta. |
| SRS-N12 | Original branding, licensed assets and compliant dependency distribution. | License inventory and required notices/source availability for chosen Stockfish build. |

Targets are engineering goals, not a service-level guarantee. Record measured results and limitations. No performance number is to be shown publicly as achieved until verified.

## 9. Security and privacy controls

- Validate Supabase-issued session tokens using the supported verification mechanism; derive identity from verified claims. Handle expiry and revocation according to provider behavior; do not trust local UI state.
- Enforce object-level access control on every game, room, profile and report operation. Use allowlisted fields for updates; no mass assignment of roles or ratings.
- Configure RLS and database grants with default-deny posture. Keep service credentials on the server only; never include in browser build or Git.
- Rate limit registration, queue actions, joins, game commands and reports by appropriate account/IP signals, with shared-network fairness. Proposed thresholds must be tested and documented separately.
- Validate move formats, token lengths, text size and enumerated values. Escape user content; use secure cookie/CSRF protections where cookie-based authentication is chosen.
- Collect minimal data. No government ID or student-ID upload in P0. Define age eligibility, consent and applicable privacy obligations before public launch. Do not claim regulatory compliance without review.
- Keep audit access limited. Account deletion should remove or anonymize personal fields under an approved policy while preserving necessary game integrity; disclose any retained records.
- Use free open-source dependencies subject to their actual licenses. Stockfish distribution requires specific license compliance; verify exact package and source obligations.

## 10. Failure handling and operations

| Failure | Required behavior |
|---|---|
| Server cold start | Show connecting state, bounded retry and cancel; do not promise immediate matchmaking |
| Auth expired | Reauthenticate or refresh using supported flow; no unauthorized actions |
| Client offline | Show reconnecting; continue authoritative rated clock; local modes may continue if assets loaded |
| Invalid move | Reject without state change; give understandable feedback |
| Duplicate/stale command | Return original outcome or conflict and latest state; never apply twice |
| Database unavailable | Reject unsafe writes, pause new matchmaking, preserve integrity |
| Process restart | Recover only verified durable games; otherwise interrupt/abort under policy |
| Engine worker failure | Stop search, offer restart/exit; no online rating effect |
| Quota/capacity reached | Reject new sessions gracefully or temporarily limit queues; no automatic paid upgrade |

Provide health/readiness endpoints without sensitive internals, structured diagnostic logs and a documented recovery runbook. Avoid abusive keep-alive schemes that circumvent free-tier policies. Backups must be tested; free service may not supply automatic point-in-time recovery.

## 11. Release verification matrix

| Gate | Required evidence |
|---|---|
| G0 | Scope approved, dependencies/licenses and provider free limits checked, architecture decisions recorded, secrets excluded |
| G1 | Responsive/auth/local tests; rules fixtures including castling, en passant, promotion and terminal states |
| G2 | Three bot presets, legal moves, worker cancellation and error paths |
| G3 | Two independent sessions, queue races, authorization, sequence/idempotency, clock edge cases, reconnect and crash tests |
| G4 | Invitation races, atomic rating tests, history authorization and PGN replay |
| G5 | RLS/abuse tests, moderation, privacy/legal review, quota/load checks, recovery and accessible deployment |

Test at minimum with two independent browser contexts, desktop and mobile emulation plus a real mobile device where available. Use deterministic clocks in unit tests and an actual network path for integration measurements. Maintain a table of requirement ID, test ID, result, evidence, environment and unresolved defect. P0 failures block release; no screenshots or generated test claims substitute for executed tests.

## 12. Traceability

| MVP module | PRD reference | SRS coverage |
|---|---|---|
| MVP-01/02 | FR-001–005, 010–012 | 001–008, N01–02 |
| MVP-03 | FR-020–023 | 010–017 |
| MVP-04/05 | FR-030, 040–043 | 020–026 |
| MVP-06 | FR-050–053 | 030–033, 036 |
| MVP-07 | FR-060–065 | 040–056 |
| MVP-08 | FR-070–072 | 034–036 |
| MVP-09 | FR-080–084 | 060–064 |
| MVP-10 | FR-005, 082–083 | 006–008, 065–066 |
| MVP-11 | FR-090–093 | 070–075 |
| MVP-12 | NFR-01–12 | N01–12 |

All SRS references in this table use the SRS- prefix (including SRS-N for non-functional requirements).

## 13. Open decisions and assumptions

- Final hosting provider, free-tier terms, static/SSR routing support and persistent connection capacity remain unverified. Choose architecture after a deployment spike.
- Final adjudication policy, precise clock start and timeout precedence, restart handling, reconnect grace for pre-game seats and rating parameters require GAME_STATE.md and RATING_SYSTEM.md approval.
- Exact supported authentication methods, account age policy, deletion/retention periods and moderation escalation must be reviewed before public release.
- Invitation expiry duration, rate limits, bot resource bounds and leaderboard eligibility thresholds need tests and documented decisions.
- No cash prizes or payment features are approved. Future competitions require separate scope, funding and appropriate compliance review.
- ₹0 means no additional cash spend; developer time, existing device and internet are not costless economically. Free provider plans can change.

## 14. Antigravity implementation contract

Read PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md and this document before coding. Implement in gate order. Use testable vertical slices rather than generating unfinished screens. Keep requirements linked to tests and update PROGRESS.md only with verified results. Use free components and never upgrade an account or request a paid API without explicit approval. Never fabricate opponents, matches, ratings, test outcomes or platform activity. Record deviations and unresolved decisions instead of silently changing requirements. Do not implement future modules or money features until separately approved.

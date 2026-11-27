# ChessMuse — Game State and Adjudication Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Proposed, idea stage / pre-MVP |
| Owner | ChessMuse engineering |
| Budget | ₹0 incremental expenditure |
| Dependencies | PRD.md, MVP_SCOPE.md, SRS.md, ARCHITECTURE.md, TECH_STACK.md, DATABASE_SCHEMA.md |

## 1. Purpose and scope

Define a deterministic, testable standard-chess lifecycle for local human play, browser-based bots, public human matchmaking and private casual matches. Online play is server-authoritative. Chess.js is the proposed rules library, not an authority for every adjudication edge case. Stockfish runs in a browser worker only for bot play and later post-game analysis. No paid services, wallets, entry fees or money prizes are part of this release. Tournaments and chess variants remain outside MVP.

Use this document to resolve game-state policy questions in the existing architecture and SRS. Changes to database constraints or transport contracts must be reviewed and documented rather than silently implemented. All policies below are proposed design decisions, not tested behavior.

## 2. Domain model and invariants

| Field | Meaning |
|---|---|
| gameId | Immutable UUID |
| whiteId, blackId | Distinct authorized participant IDs |
| mode | public or private (online only) |
| rated | True only for eligible public human matches |
| category | bullet, blitz, rapid |
| status | active, completed, aborted |
| initialFen, currentFen | Canonical server-generated positions |
| ply | Number of committed half-moves; starts at zero |
| version | Monotonically increasing revision; starts at zero |
| baseMs, incrementMs | Immutable approved time control |
| whiteMs, blackMs | Remaining time at most recent clock anchor |
| activeColor | w or b; null in terminal game |
| clockAnchorAt | Durable UTC timing anchor; null at terminal state |
| pendingDrawBy | Player ID or null |
| result, termination | Canonical result and termination reason |
| startedAt, endedAt | Server timestamps |
| rematchOf | Optional previous game ID |

A version increments for every committed state-changing command, including draw offers, while ply increments only for legal accepted moves. Connection presence is ephemeral and does not change the game version. The public transport field `sequence` or `expectedSeq` in earlier documents is an alias for version, not ply; prefer `version` and `expectedVersion` in final contracts and never expose conflicting values.

Active games have no result or end timestamp. Terminal games have no running clock or pending offer. Every accepted move has exactly one associated command and contiguous ply. Current FEN must equal replay of initial FEN and committed UCI moves. No player may occupy two online game seats concurrently. Local/bot state is independent of online database records and cannot affect ratings.

## 3. Lifecycle and matchmaking

```mermaid
stateDiagram-v2
  [*] --> Queued
  Queued --> Cancelled: leave queue
  Queued --> Reserved: pair candidates
  Reserved --> Queued: readiness fails
  Reserved --> Active: both ready + atomic creation
  Active --> Completed: valid terminal result
  Active --> Aborted: system interruption
  Completed --> [*]
  Aborted --> [*]
```

Queued and reserved are in-memory matchmaking states, not `games.status` values. A reservation is a proposed 15-second handshake requiring both authenticated connected players to acknowledge readiness. If a player fails, cancel reservation and return the other eligible player to the queue with original wait priority. Expired reservations never create a game or change ratings. For private matches, require creator and joiner readiness before atomically consuming the invitation and creating the game; the invitation states remain open, consumed, cancelled, expired. Validate token expiry again at commit. Keep a short reservation lease to prevent double pairing. On transaction uncertainty, check seats and existing invitation redemption before retrying.

Start the game only once both players are ready and seats are committed. Use a server-defined common start anchor, proposed 3 seconds after creation, allowing the snapshot to reach clients. Before anchor, reject moves and other player commands as NOT_STARTED (resignation may be allowed as a separately tested cancellation policy; MVP rejects it). Server recovery aborts any pre-start active game after restart. At anchor White's clock starts automatically even if a player disconnects. Disconnect is never a separate durable game status. No automatic loss based solely on socket absence.

## 4. Chess rules and history

Start standard chess from `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`. White moves first. Validate all moves through a shared rules adapter; server uses its own instance and history. Enforce check, pins, castling rights and attacked transit squares, en passant including discovered check, and four legal promotion choices (q, r, b, n). Never permit king capture. Missing promotion is rejected; the UI asks before sending a move and the clock continues. Store UCI, SAN, FEN after move, clock values and authoritative timestamp. Reconstruct engine history by replaying UCI moves, not merely loading latest FEN. Treat replay mismatch as integrity failure and stop unsafe mutations.

Position identity for repetition comprises piece placement, side to move, castling rights and en passant target only if a legal en passant capture is available. Ignore halfmove/fullmove counters for identity. Count the initial position and every accepted resulting position. Preserve halfmove counters for 50/75-move rules. Do not use a generic `isGameOver()` or `isDraw()` to automatically end a claimable draw.

### 4.1 Terminal rules

After a legal move, evaluate checkmate first, then stalemate, dead position, fivefold repetition and 75-move rule. Checkmate on the 150th halfmove wins rather than draws. A dead position means neither player can checkmate by any possible legal sequence, not merely a lack of common mating material. Standard insufficient-material fixtures are necessary but not exhaustive. Implement and review a correct adjudicator or block rated launch; never use an unverified heuristic as final authority. Apply the same standard to casual online play; if unable to decide safely, halt the affected match and use an audited interruption rather than inventing a chess result.

Threefold repetition and 50 moves by each side without pawn movement or capture are claimable, not automatically terminal. A player whose turn it is may claim on the current position or declare an intended legal move that would establish the threshold. Validate intended move on a clone without mutating live state; if valid claim, terminate without appending the intended move. Invalid claims leave the position and clock anchor unchanged; no physical-tournament time penalty in this online MVP policy. Rate-limit invalid claims. This is a disclosed platform adaptation, not a claim of full tournament-rule certification.

## 5. Time controls and clock model

| Category | Control | Base (ms) | Increment (ms) |
|---|---|---:|---:|
| Bullet | 1+0 | 60000 | 0 |
| Blitz | 3+2 | 180000 | 2000 |
| Rapid | 10+0 | 600000 | 0 |

Enable Rapid public queue first to concentrate early users. Other controls are tested before enabling their queues. Local mode may support untimed games; online never accepts arbitrary client-specified controls. Private games use the same allowlist and are casual.

During a healthy server process, use a monotonic clock. Persist UTC anchor and remaining milliseconds for auditing; never infer trustworthy monotonic elapsed time from browser or wall-clock changes. At command receipt r, remaining time of active side = max(0, anchorRemaining - max(0, r - anchorMonotonic)). Deadline = anchorMonotonic + anchorRemaining. Capture receipt time at validated transport ingress before asynchronous database work, and preserve ordering with a per-game queue. No client clock or claimed timestamp grants time credit. Do not grant lag compensation in MVP. A command at or after the deadline loses precedence to timeout. A legal move received strictly before deadline may complete even if DB processing ends later. Illegal moves, draw offers and rejected commands do not stop or reset clocks.

On accepted move, subtract elapsed time from mover, add increment once, and start opponent clock at server receipt r (or agreed future initial anchor for the first move only). This deterministic policy charges processing/network delay to the next player and must be disclosed; monitor latency and disable controls when performance is inadequate. Terminal moves stop both clocks. A timed-out player loses unless opponent cannot possibly checkmate by any legal sequence from current position; then draw. This possible-mate test differs from the symmetric dead-position test. Example: king alone cannot mate, while two knights can sometimes mate with cooperation. Uncertain adjudication blocks rated release.

Deadline callbacks enqueue a timeout check; never directly mutate state. Recheck active side, anchor and actual deadline inside serialized processing; stale callbacks are harmless. Ensure callbacks cannot overtake earlier received commands. Cancel and reschedule after accepted move. Server logs use UTC; runtime elapsed calculations use monotonic time. Browser displays estimated remaining time from server snapshot and local monotonic elapsed estimate, clamps to zero, and waits for server result. Display correction must never send a clock update to server. Background throttling does not change authoritative time.

## 6. Commands and snapshots

Provisional Socket.IO mapping consistent with architecture; final contract belongs in SOCKET_EVENTS.md. Authenticate connection and recheck game membership, account restrictions, token validity and input bounds per action. Use strict schemas; reject unknown trusted fields such as playerId, FEN, clock and rating. UUID commandId, gameId and nonnegative expectedVersion are required for state mutations. Internal timeout/abort commands are never accepted from clients.

| Event | Action |
|---|---|
| game:move | from, to, optional promotion |
| game:resign | Resign own active match |
| game:draw_offer | Offer draw |
| game:draw_response | Accept or decline pending opponent offer |
| game:draw_claim | Current or intended-move claim |
| game:resume | Request authorized current snapshot |
| game:rematch | Express mutual rematch intent |
| game:snapshot | Server authoritative committed state |
| game:matched | Server committed game and seat details |

```json
{"gameId":"11111111-1111-4111-8111-111111111111","commandId":"22222222-2222-4222-8222-222222222222","expectedVersion":12,"from":"e2","to":"e4","promotion":null}
```

Example payload only; actual position must permit the move. Snapshot includes game ID, version, ply, status, players/colors, time control, current FEN, history cursor or bounded move page, whiteRemainingMs and blackRemainingMs evaluated as of serverTime, activeColor, start time, pending offer, result and termination. Include timing metadata for accurate display, but not secrets or internal moderation data. Acknowledgements include commandId, accepted/rejected, code, version and optionally snapshot/cursor. Example codes: ILLEGAL_MOVE, NOT_YOUR_TURN, STALE_VERSION, GAME_ENDED, NOT_STARTED, INVALID_CLAIM, NOT_AUTHORIZED, RATE_LIMITED, TEMPORARILY_UNAVAILABLE. Never expose game existence to unauthorized users through differentiated errors.

## 7. Atomic command pipeline

1. Authenticate, validate payload and authorize actor. Capture receipt and enqueue with deterministic ingress order.
2. Lock game row in PostgreSQL transaction; check existing command ID first. Matching actor/type/canonical request hash returns stored response. Reused ID with different payload or actor is rejected.
3. Verify active state and clock start; resolve any elapsed deadline before processing new state-changing player command. Verify expectedVersion, action eligibility and turn where relevant.
4. Reconstruct authoritative rules state or validate cache against version. Compute candidate transition on a clone.
5. Insert command record, append move if any, update version/snapshot/clock anchor; terminal commands additionally finalize ratings and clear seats in same transaction.
6. Commit before updating cache, acknowledging or broadcasting. On rollback discard candidate; on unknown commit query command key before retrying. No successful acknowledgement for uncommitted data.
7. Publish current snapshot to authorized game room. A duplicate response may describe an older version; client must not overwrite newer state. Missing versions or conflicting FEN trigger authorized full resync.

Use game_commands outcomes and request hashes defined in DATABASE_SCHEMA.md. Bound rejected-command retention and rate-limit writes. Transient failures should not be persisted as permanent rejections. Ingress order and deadline ordering require deterministic tests; single-process architecture only, no multi-instance matchmaking until coordination design exists.

## 8. Draw offers, resignation and rematch

A draw offer is allowed once per player's turn, proposed after at least one accepted move by each player. Only one outstanding offer; opponent may accept or decline. Offer does not pause clocks; offer remains valid until opponent accepts, declines, makes a move, or game terminates. Rate limit repeated offers and suppress duplicate UI notifications. To allow offering before own move, retain offer across offerer's next move. No self-acceptance. Resignation is available to either participant after start, independent of whose turn it is, unless deadline or earlier terminal command already wins precedence. Draw acceptance, claim, resignation and timeout all serialize through the same game queue. A terminal result is immutable in MVP; moderation records are separate.

Mutual rematch is ephemeral intent with proposed 60-second expiry. Revalidate both players' eligibility and availability; create a new UUID with swapped colors and same control. Never reset old game. Private rematch remains casual; public rematch is proposed casual to reduce rating farming. Rematch cannot allocate seats before old terminal transaction commits. No automatic rematch after system interruption.

## 9. Reconnect and crash recovery

Authenticate again on new socket, verify membership, join room, retrieve durable state and current projected clocks. Client discards pending speculative state, reconciles unknown command IDs and restores board from server. Use bounded exponential backoff with jitter; refresh expired tokens through approved auth flow. Multiple sockets for same player share identity, not separate seats; stale version and command deduplication prevent double moves. A player signing out clears private cached data. Never pause online clocks on ordinary connection loss. No special reconnect grace after game start.

MVP recovery policy: on process restart abort all active games belonging to the lost process because monotonic anchors cannot be reconstructed reliably. Atomically set status aborted, result *, termination interrupted, clear pending offer and clocks, set endedAt, remove seats, increment version, and leave ratings untouched. Rebuild service readiness only after recovery succeeds. Completed games survive restart unchanged. If persistence becomes unavailable, stop new games and unsafe mutations, show degraded service, and abort affected games when persistence returns if clock integrity is uncertain. Do not mark terminal outcome locally while database is unavailable. Avoid retry storms and do not bypass free-host sleep policies.

## 10. Result codes and ratings

| Reason | Result |
|---|---|
| checkmate, resign, timeout | 1-0 or 0-1 as appropriate |
| timeout_insufficient_mating_material | 1/2-1/2 |
| stalemate, dead_position, draw_agreement | 1/2-1/2 |
| threefold_claim, fifty_move_claim, fivefold, seventyfive_move | 1/2-1/2 |
| interrupted, cancelled | * (aborted) |

Rated eligibility: public human match flagged rated at creation, valid completed result, no interruption. No bot, local, private or casual rating changes. Lock rating rows in deterministic player-ID order; update both and insert exactly two unique rating events in the result transaction. Proposed Elo defaults 1200, K=32; expected score = 1/(1+10^((opponentRating-ownRating)/400)). Use both pre-update ratings and score 1, 0.5 or 0. Exact rounding and floor require RATING_SYSTEM.md; do not enable rated queue until approved and tested. No manual rating edits or duplicate events. Public leaderboards show eligible real players only.

## 11. Local and bot state

Local controller owns rules, history, optional clocks, promotion and restart. Same chess adjudication rules apply; no online rating or server seat. Local state may be saved on device with schema version and validated on load. For local clocks use monotonic elapsed time within session; if page reload cannot safely reconstruct timing, offer restart or untimed continuation clearly labelled. No promise of full offline installation.

Bot controller uses a Stockfish WASM worker, sends UCI initialization, position and bounded search commands, and validates returned bestmove against current legal position. Tag searches with generation ID; ignore responses after restart, cancellation, terminal state or changed position. Stop worker on exit; handle missing engine assets and worker failure with retry/exit. Never run engine assistance during live competitive game. Bot levels are proposed skill presets, not certified ratings. Clearly label computer opponent. No paid inference API.

## 12. Acceptance tests and release gates

| ID | Scenario | Expected |
|---|---|---|
| GS-01 | Pairing race / readiness expires | No duplicate seats; eligible player requeued |
| GS-02 | Move before start anchor | Rejected without advancing version |
| GS-03 | Wrong player or illegal move | No state mutation |
| GS-04 | Castle through check | Rejected |
| GS-05 | En passant exposes king | Rejected |
| GS-06 | All four promotions | Legal result and notation correct |
| GS-07 | Duplicate command, lost acknowledgement | One accepted move, same durable outcome |
| GS-08 | Same ID altered payload | Rejected |
| GS-09 | Stale version or reordered snapshots | No overwrite; resync |
| GS-10 | Move just before / exactly at deadline | Accepted before; timeout at deadline |
| GS-11 | Timeout callback delayed or stale | No extra time or incorrect result |
| GS-12 | Increment with retry | Applied exactly once |
| GS-13 | Invalid move or draw offer | Clock continues, no reset |
| GS-14 | Checkmate on 150th halfmove | Win, not 75-move draw |
| GS-15 | Threefold and 50-move claim | Valid claim draws; invalid claim does not |
| GS-16 | Intended move establishes claim | Draw without recording intended move |
| GS-17 | Fivefold / 75 moves | Automatic draw |
| GS-18 | Same board with different castling or legal EP | Correct repetition identity |
| GS-19 | Dead position beyond simple material cases | Correct adjudication or release blocked |
| GS-20 | Timeout with opponent unable to mate | Draw |
| GS-21 | Timeout with possible cooperative mate | Opponent wins |
| GS-22 | Draw accept vs move vs timeout race | Single ordered outcome |
| GS-23 | Disconnect and reconnect on new session | Same game and continuing clocks |
| GS-24 | Crash before/after commit | No partial result; recover durable state |
| GS-25 | Restart with active games | Abort, clear seats, no ratings |
| GS-26 | Concurrent terminal commands | One outcome, exactly two eligible rating events |
| GS-27 | Private or bot game finishes | No rating events |
| GS-28 | Rematch consent expires or races | No duplicate games |
| GS-29 | Stale bot response after reset | Ignored |
| GS-30 | 20 concurrent games on warm server | Measure p95 acknowledgement; target <500 ms |

Use fake monotonic clock and deterministic event queue tests, real PostgreSQL transaction tests, and two independent browser contexts for integration. Test wall-clock jumps, background tabs, provider interruptions and network packet duplication. Store actual evidence in PROGRESS.md. No rated launch before draw, timeout, clock, authorization and transaction correctness tests pass. Free-tier limits and actual capacity remain unverified.

## 13. Decisions and implementation handoff

Proposed decisions introduced here: 15-second readiness handshake, 3-second common start anchor, strict server receipt deadline, no lag compensation, current/intended-move draw claims, casual rematches, abort on process restart. Confirm UI copy and policies before public beta. Database schema supports the listed durable statuses; readiness leases are ephemeral. Review whether additional migration constraints are necessary for future anchor and draw offer semantics. Exact rating rounding, final socket names, claim payload schema and correct dead-position/possible-mate adjudicator implementation remain open. Do not assert full FIDE compliance without independent rule review.

Antigravity must read all prerequisite documents, implement pure domain functions and tests first, then persistence and transport, then UI integration. Never trust client board or clocks. Never add paid services or wagering. Record discrepancies and resolve them explicitly. Do not mark any requirement complete without executed tests.

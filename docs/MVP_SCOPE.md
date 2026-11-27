# ChessMuse — MVP Scope and Release Gates

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed; idea stage / pre-MVP |
| Budget | ₹0 incremental expenditure |
| References | PRODUCT_OVERVIEW.md, PRD.md v1.0 |
| Audience | Founder, Antigravity, developers and testers |

## 1. Purpose

Deliver the smallest reliable, free-to-play standard chess website that demonstrates real human multiplayer, local play and browser-based AI. Validate whether students return to play and whether college communities want organized events. This is a scope contract, not a claim that any feature has been built.

The PRD defines the wider product. This document narrows its P0 release; P1 and P2 must not be implemented automatically. When documents disagree, record the conflict and obtain a product decision before expanding scope.

## 2. Release definition

- Platform: responsive web application; desktop and mobile browsers, minimum target width 360px.
- Geography: initial validation in Hubballi–Dharwad; no geographical restriction required for ordinary gameplay unless compliance dictates otherwise.
- Standard chess only, with reliable legal moves and documented adjudication rules.
- Guests can play local and bot games; authenticated players can play real online opponents.
- No payments, premium plans, paid APIs, player-funded prizes, cash balances or withdrawals.
- First public matchmaking pool: Rapid 10+0 proposed. Bullet 1+0 and Blitz 3+2 supported in tested game configuration, with public queues enabled only when demand and reliability justify them.
- No native mobile app; no promise of uninterrupted free-tier availability.

## 3. Included modules and acceptance criteria

| ID | P0 deliverable | PRD reference | Minimum acceptance |
|---|---|---|---|
| MVP-01 | Landing and navigation | FR-001, 010–012 | Four main play modes discoverable; responsive; honest empty, loading and error states |
| MVP-02 | Authentication and onboarding | FR-002–005 | Sign in, session restoration, sign out, unique handle, protected routes and recovery if enabled |
| MVP-03 | Standard chessboard | FR-020–023 | Correct initial board, legal destinations, promotion chooser, move history, board flip and rule tests |
| MVP-04 | Local two-player game | FR-030 | Two humans complete legal games on one device; no rating changes; optional timer and restart |
| MVP-05 | Bot game | FR-040–043 | Three labelled difficulty presets; legal moves from worker; restart and worker cleanup; no rating changes |
| MVP-06 | Human matchmaking | FR-050–053 | Two distinct signed-in users receive exactly one shared match; cancel and disconnect handled |
| MVP-07 | Authoritative live game | FR-060–065 | Server validates moves, clocks and results; reconnect, draw, resign, timeout and mutual rematch tested |
| MVP-08 | Private challenges | FR-070–072 | Expiring invite link; two authenticated players only; default casual; revocation and invalid-link handling |
| MVP-09 | Ratings and leaderboard | FR-080–084 | Rating changes only for eligible completed rated matches; atomic finalization; real leaderboard |
| MVP-10 | Profile, history and replay | FR-005, 082–083 | Real statistics, preferences, paginated completed games, replay and PGN export |
| MVP-11 | Reporting and basic admin | FR-090–093 | Report submission, scoped moderation, suspension, audit record and appeal contact |
| MVP-12 | Public beta readiness | NFR-01–12 | Security, accessibility, recovery, licensing, policy and quota checks; deployment verified |

### 3.1 Guest and account boundary

A guest can open local or bot play without registering. Guest game data stays on-device. Online queues, friend invitations, persistent profile/history and competitive ratings require authentication. Do not require government identity documents or student ID uploads. Public profiles show only approved fields. Privileged actions are enforced by server authorization and database access controls.

### 3.2 Board and game rules

Use a tested chess rules library. Implement standard movement, check, king safety, castling, en passant, all four promotion pieces, checkmate and stalemate. Support resignation, agreed draw, repetition and move-count draws under a documented adjudication policy. Verify differences between library behavior and FIDE-style claimable/automatic draws. Correct timeout and dead-position treatment must be tested before rated play; no silent approximation. Record SAN, machine-readable moves, starting position, final result and PGN. No undo in online games.

### 3.3 Bot and local game

Use Stockfish in a browser Web Worker with bounded resources. Provide beginner, intermediate and advanced presets without claiming calibrated Elo. Stop stale calculations on restart, route change or terminal result. Local play works without a network after required assets are loaded; reopening offline is not promised. Neither mode modifies online ratings.

### 3.4 Real-time play

The game server is authoritative for membership, colors, turn, position, sequence, clocks and outcome. Accept moves only from the correct authenticated participant, with expected sequence and unique command identifier. Serialize game mutations and timeout finalization. Persist accepted moves and results; duplicate commands must not advance state twice. Client clocks are estimates only. A reconnect restores authoritative state, not the browser's local board. Rated clocks continue during disconnection. Server failure must lead to documented recovery or an interrupted/aborted game without fabricated results or rating changes. If persistence fails, reject further mutations safely.

### 3.5 Ratings

Proposed starting rating 1200 and Elo K=32, subject to RATING_SYSTEM.md approval. Separate categories by rated time control. Casual, bot, local and aborted games do not change ratings. Store result and rating events atomically and idempotently. Public rankings use real eligible players and documented tie-break rules. Never fabricate online population or opponents.

### 3.6 Essential fair play

Server-side validation, rate limiting, scoped reporting, human moderation, sanctions with reasons, audit logs and an appeal channel are P0. Automated anomaly flags are review signals, not proof of cheating. Do not claim to prevent all engine assistance. No invasive device monitoring or public chat in the MVP.

## 4. Screen inventory

| Screen | Proposed route | Access |
|---|---|---|
| Landing | / | Public |
| Sign in / register | /login, /register | Public |
| Onboarding | /onboarding | Authenticated |
| Player dashboard | /home | Authenticated |
| Local chess | /play/local | Public |
| Bot chess | /play/bot | Public |
| Online matchmaking | /play/online | Authenticated |
| Friend challenge | /play/friend | Authenticated |
| Invitation | /invite/[token] | Public entry; authenticated join |
| Live game | /game/[id] | Participants |
| Completed game | /games/[id] | Authorized viewer |
| Match history | /history | Authenticated |
| Profile | /profile/[handle] | Public approved fields |
| Leaderboards | /leaderboards | Public |
| Settings | /settings | Authenticated |
| Help, privacy, terms | /help, /privacy, /terms | Public |
| Moderation/admin | /admin | Authorized staff |

Routes are proposals. Final routing must support direct links and refresh on the chosen free deployment architecture. Do not ship menu items for unavailable features as working controls.

## 5. Explicit exclusions

| Feature | Status / reason |
|---|---|
| Built-in free tournaments, college clubs and certificates | P1; validate demand using existing tools first |
| Spectator mode, puzzles, post-game engine analysis | P1; after stable multiplayer |
| AI coaching and regional-language lessons | P2; no paid LLM API |
| Friends lists, chat, clubs and social feeds | P2; moderation and privacy design required |
| Chess960, Atomic, 2v2 and 4-player chess | P2; separate rules and tests |
| Cash entry, player-funded prizes, wallets, deposits, withdrawals | Prohibited within current scope; no payment implementation |
| Sponsor-funded cash prizes | Separate funding, founder approval and legal review required |
| Subscriptions, advertisements, paid cosmetics | Not part of MVP |
| Native Android/iOS apps | Future decision |
| Redis, microservice clusters, paid monitoring, paid hosting | Avoid until justified and explicitly approved |

All player features remain free when implemented. Free does not mean unlimited infrastructure capacity. A manual pilot tournament using Lichess or other eligible existing tools is a validation activity, not a built-in MVP feature.

## 6. Delivery gates

| Gate | Work | Exit evidence |
|---|---|---|
| G0 | Documentation, repository, dependency and hosting checks | Approved scope, architecture decisions, free limits verified, no secrets committed |
| G1 | Responsive UI, auth and local chess | Auth flows tested; board and rules fixtures pass; mobile and keyboard checks |
| G2 | Browser bots | Worker tests, legal responses, three presets, failure/restart handling |
| G3 | Online play | Two independent sessions; queue, clocks, illegal moves, duplicate commands, reconnect and outage tests |
| G4 | Invitations, ratings, history | Seat/token authorization, transaction tests, replay, actual leaderboard |
| G5 | Safety and beta | RLS/auth tests, moderator workflows, capacity/recovery checks, legal/policy and licensing review |
| G6 | P1 expansion decision | Evidence of recurring play and organizer demand; separately approved requirements |

Do not mark a gate complete from screenshots alone. Each gate requires actual test evidence and a record of outstanding limitations. No fixed delivery date is guaranteed.

## 7. Minimum release test matrix

| Test | Expected result |
|---|---|
| Pawn double move, en passant and pinned pieces | Only legal moves accepted |
| Castling through check and missing rook | Rejected |
| Underpromotion | All four permitted choices supported |
| Checkmate and stalemate | Correct terminal status, no later moves |
| Draw and timeout edge cases | Match documented adjudication policy |
| Opponent sends forged or out-of-turn move | Rejected without mutation |
| Duplicate move / stale sequence | Applied at most once; resync as needed |
| Queue cancel vs match race | Deterministic state; no orphan or duplicate game |
| Reconnect during live game | Correct position, sequence, clock and result |
| Move vs timeout race | Single deterministic result |
| Process restart / database unavailable | Recover or abort safely; no false winner |
| Duplicate finalization | One outcome and one eligible rating event per player |
| Third player joins private room | Denied |
| Expired invitation | Clear error; no access |
| Non-admin calls moderation endpoint | Denied |
| Guest completes bot game | No competitive rating change |
| Bot worker crashes or game restarts | Clear error/retry; no stale move |
| Mobile viewport 360px | Board and essential controls usable without overflow |
| Quota or capacity exhausted | Honest error or controlled rejection; no paid upgrade |

## 8. Free infrastructure constraints

Use the PRD's proposed TypeScript/Next.js frontend, Node.js/Express and Socket.IO backend, Supabase Auth/Postgres, Chess.js and Stockfish. Use in-memory matchmaking on a single server initially, not Redis. Frontend hosting and WebSocket server providers remain candidates pending verification of current free-plan terms, commercial use, quotas, cold starts, static/dynamic routing and persistence. Local development is the fallback if no compliant free deployment is available. No billing activation or automatic upgrade. Keep secrets server-side; distribute engine assets with applicable licenses and source obligations.

## 9. Validation metrics (targets, not results)

| Metric | Initial target |
|---|---|
| Registered players | 100 |
| Founding pilot registrations | 32 from at least two colleges |
| Founding pilot actual participants | 20+ |
| Organizer interviews | 10 |
| Median matchmaking wait during scheduled sessions | Under 10 seconds, subject to demand |
| Warm-server move acknowledgement p95 | Under 500ms in representative tests |
| Initial load test | 20 concurrent games; record achieved capacity |
| Cash expenditure | ₹0 |
| Retention | Measure weekly cohorts; no baseline claimed |

Track queue abandonment, completed games, returning players, reconnect failures and organizer feedback. These are validation goals, not launch guarantees. The pilot may run before the platform is ready using existing free tools.

## 10. Release blockers and open decisions

Public beta is blocked by unresolved critical security issues, incorrect chess results, unauthorized access, duplicated ratings, unsafe outage handling, unreviewed privacy/age policy, license violations or required spending. Rated play stays disabled until adjudication and competitive integrity tests pass. Do not publish fabricated metrics or describe planned features as available.

Resolve before the affected implementation: exact auth provider configuration, deployment runtime, public queue presets, rating eligibility and provisional policy, timeout and draw rules, personal data retention/deletion, age eligibility and policy review. Brand and domain availability are not established. Tournament formats are outside P0.

## 11. Antigravity operating rules

1. Read PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md and AGENTS.md before coding. Read relevant technical specifications before implementing their modules.
2. Work on one approved gate at a time. Do not implement P1/P2 or payment features without explicit scope approval.
3. Keep all game mutations authoritative, testable and consistent. Never replace a real backend with fake production data.
4. Use only free tools and dependencies with compatible licenses. Stop before activating any paid service.
5. Record each requirement ID, changed files, test commands/results, known limitations and unresolved decisions in PROGRESS.md.
6. If a prerequisite document or decision is missing, identify it rather than silently making irreversible security, infrastructure or business decisions.
7. Treat a feature as complete only when its acceptance criteria are demonstrably met.

## 12. Definition of done

The MVP is ready for a limited public beta only when all P0 deliverables have verified acceptance evidence, no critical release blockers remain, free-tier deployment is demonstrated, privacy/terms and support procedures are reviewed, and the founder approves release. Until then the product remains under development, with no claim of active users, revenue, partnerships or production readiness.

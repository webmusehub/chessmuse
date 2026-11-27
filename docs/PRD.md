# ChessMuse — Product Requirements Document (PRD)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Product status | Idea stage / pre-MVP |
| Owner | Founder / product owner |
| Platform | Responsive web application |
| Budget | ₹0 incremental cash expenditure |
| Pricing | All player gameplay and learning features free |
| Related document | PRODUCT_OVERVIEW.md |

## 1. Purpose and product vision

ChessMuse is a proposed free online chess platform for playing, learning and competing. It combines human multiplayer, clearly identified computer opponents, private challenges, local chess and community competitions. Initial validation focuses on college communities in Hubballi–Dharwad, India. No existing product, paying customers, partners or traction are claimed.

This PRD defines product behavior and release acceptance criteria. Architecture, database definitions, API contracts and visual specifications will be maintained in separate documents. Requirements marked future must not be presented as implemented or included in the MVP without approval.

## 2. Objectives and non-goals

- Deliver legal, reliable standard chess on desktop and mobile browsers.
- Make human matchmaking, bots and private challenges accessible without payment.
- Build a foundation for college tournaments and repeat community engagement.
- Operate within verified free-tier limits; avoid paid APIs and automatic upgrades.
- Validate demand before undertaking broad expansion.

Non-goals: copying competitor branding or assets; native mobile apps in MVP; paid subscriptions or gated gameplay; player-funded prize pools, deposits, withdrawals, wagering or cash wallets; claiming perfect cheat detection; guaranteed unlimited capacity on free infrastructure.

## 3. Users and permissions

| Role | Capabilities |
|---|---|
| Visitor | View public pages, try local chess or bots, register |
| Player | Manage own profile, play online, invite friends, view history, report abuse |
| Organizer (P1) | Manage assigned tournaments, approve registrations, review results |
| Moderator | Review reports, apply permitted sanctions, record reasons |
| Administrator | Manage platform settings, accounts and roles, audit actions |

Roles must be enforced on the backend, not by UI visibility. Users cannot grant themselves privileged roles. Guest local/bot games remain on-device unless explicitly saved after sign-in. Age policy and eligibility must be decided before public release; avoid collecting unnecessary age or identity data. Public chat is deferred until moderation and child-safety controls are defined.

## 4. Release priorities

P0 = MVP launch blocker; P1 = next release; P2 = future. Build P0 in testable slices. P1 and P2 routes should be omitted from production navigation or clearly labelled as unavailable, not fake working features.

| Module | Priority |
|---|---|
| Landing, authentication, dashboard, preferences | P0 |
| Standard chess rules and interactive board | P0 |
| Local 1v1 and browser-based AI | P0 |
| Online 1v1, clocks, matchmaking, private rooms | P0 |
| Match history, ratings, global leaderboard | P0 |
| Reporting, account moderation, essential admin and security | P0 |
| Free-entry tournaments, college clubs, certificates | P1 |
| Spectating, puzzles, basic post-game analysis | P1 |
| Advanced coaching, friends, social features, variants | P2 |

## 5. Functional requirements

### 5.1 Public website and authentication

| ID | Requirement | Acceptance criterion |
|---|---|---|
| FR-001 | Public landing explains game modes, free access and project status | Responsive landing loads without sign-in and makes no false claims |
| FR-002 | Registration and sign-in using configured Supabase Auth methods | Valid credentials create a session; invalid credentials show safe errors |
| FR-003 | Session restoration, sign-out and supported account recovery | Refresh restores valid session; sign-out revokes local access; recovery flow tested if enabled |
| FR-004 | Protected routes and onboarding | Unauthenticated online actions redirect to sign-in; user chooses unique valid handle |
| FR-005 | Profile preferences | User can edit permitted fields, board theme, sound and orientation; changes persist as appropriate |

Authentication methods depend on verified free-tier limits; email delivery and OAuth configuration must be tested before release. Never expose service-role credentials to browsers.

### 5.2 Dashboard and navigation

FR-010: Show Play Online, Play Bot, Play Friend and Local Chess as primary actions. Show real recent games, ratings and relevant queue availability. New accounts receive honest empty states. FR-011: Provide profile, history, leaderboard, settings, help and reporting access. FR-012: Loading, offline, empty and error states must exist for each asynchronous view.

Acceptance: every visible enabled action works; no fabricated matches, active-user numbers, rankings or testimonials. Mobile navigation remains accessible without horizontal scrolling.

### 5.3 Standard chess board and rules

FR-020: Standard 8×8 board with correct initial arrangement, click/tap movement and optional drag-and-drop, legal destinations, last move highlight, check indicator, captured pieces, move list, board flip and promotion chooser.

FR-021: Use a tested chess rules library for move legality, king safety, castling, en passant and all four promotion choices. No move may capture a king or leave the moving side in check.

FR-022: Handle checkmate, stalemate, dead positions where reliably supported, resignation, agreed draw, timeout, repetition and move-count draws. Proposed policy follows FIDE-style distinction between claimable threefold/50-move and automatic fivefold/75-move draws; validate library behavior and explicitly implement missing semantics before ranked launch. Timeout is a draw if the opponent cannot possibly checkmate under the adopted rules; do not assume a simple material heuristic is universally sufficient. Document any supported rule limitations before enabling ranked play.

FR-023: Store moves in SAN and machine-readable coordinates, with FEN snapshots and PGN export for completed standard games. Include starting position, result and time control.

Acceptance: automated tests cover pinned pieces, illegal castling, en passant exposing check, underpromotion, checkmate, stalemate, repetitions, move-count thresholds and timeout edge cases. All modes use consistent rules; rated online games never rely on the browser as authority.

### 5.4 Local 1v1

FR-030: Two humans play on one device without account or network after required assets load. Optional clocks, board flip and restart. Local undo is allowed by explicit control; no competitive rating changes. Local games can be reset without affecting any online match.

Acceptance: two players complete a legal game in airplane mode after assets are loaded. Full offline reopening requires separately tested offline asset caching and is not assumed in MVP.

### 5.5 AI bot mode

FR-040: Browser-based Stockfish in a Web Worker, with clearly labelled bot opponent and beginner/intermediate/advanced strength presets. FR-041: Choose side, difficulty and optional time control; allow resignation and restart. FR-042: Stop engine computation when leaving or restarting a game; discard stale worker responses. FR-043: Provide a clear error or retry if the engine fails to load; do not silently substitute an online human queue.

Acceptance: engine never blocks the UI noticeably, returns legal moves, handles terminal states and cannot alter competitive ratings. Presets are not marketed as verified Elo unless calibrated. Engine binaries and corresponding source/license notices must satisfy distribution obligations.

### 5.6 Real-time human matchmaking

FR-050: Authenticated players select ranked or casual and a supported time control. Initial proposed presets: Bullet 1+0, Blitz 3+2 and Rapid 10+0; start public queues with Rapid and expand only as activity permits. FR-051: Join, cancel and retry queue; prevent duplicate active queue entries or concurrent rated matches per account. FR-052: Match compatible time-control and rating pools; widen rating range according to configurable wait policy. Assign colors fairly. FR-053: Show waiting status without inventing opponents or wait estimates. If no match is available, offer a labelled bot or private invitation, never an undisclosed bot.

Acceptance: two authenticated clients can enter the same queue and get exactly one shared game; cancellation racing with matching resolves deterministically; disconnect removes stale queue entries; users cannot match themselves. Target median matchmaking under 10 seconds during scheduled sessions is a validation goal, not a guarantee.

### 5.7 Online game lifecycle and clocks

FR-060: Server owns game ID, participants, color, position, move sequence, clock state and result. Lifecycle: created → active → finished or aborted. Connection status is separate from game status.

FR-061: Move commands include game ID, unique client command ID, expected sequence and requested move. Server authenticates membership, checks turn, clock and legal move, commits once and broadcasts authoritative state. Duplicate commands are idempotent; stale or rejected moves return current state or a resync instruction.

FR-062: Use server-authoritative elapsed time, with per-move increment only after accepted moves. Client clocks are display estimates. Serialize moves and timeout finalization; define a deterministic server receipt cutoff. Client timestamp cannot extend a clock.

FR-063: Reconnect resumes the same game with authoritative position, clocks and history. Disconnect does not pause rated clocks. A server outage must not fabricate a winner; recover from durable state or mark the game interrupted/aborted without rating change under documented policy.

FR-064: Support resign, draw offer/accept/decline and applicable draw claims. Only participants may act. Final result and rating changes are applied once, even if events are retried. FR-065: Show results, reason, rating delta if eligible, rematch and return to dashboard. Rematch creates a new game only with mutual consent.

Acceptance: two browser sessions remain synchronized; illegal, duplicate, out-of-turn and unauthorized moves are rejected; timeout/move races, reconnects, simultaneous resignations and duplicate result events are tested. No post-terminal move changes the board or ratings.

### 5.8 Private rooms

FR-070: Create unpredictable invitation links with selected time control and expiration. FR-071: Join only with valid invitation and distinct authenticated account. Host can cancel before start; full/expired rooms return clear errors. Private games are casual by default in MVP to limit rating abuse. FR-072: Invitation token is scoped to the room and cannot grant admin privileges; avoid exposing private-room data to unrelated users.

Acceptance: two friends can join and complete a match; third player cannot occupy either seat; expired and revoked links fail safely.

### 5.9 Ratings, profiles and history

FR-080: Maintain separate ratings per supported rated time-control category; proposed starting rating 1200 and simple Elo with configurable K-factor (initial proposal K=32). Document exact algorithm and provisional policy in RATING_SYSTEM.md. Bot, local, casual and aborted games do not change ratings.

FR-081: Apply rating updates transactionally with game result; record before/after and delta. FR-082: Profile shows actual games, wins/draws/losses, ratings and recent matches. FR-083: History supports pagination, result/time-control filters and completed-game replay. FR-084: Leaderboard shows eligible players sorted by real ratings, with deterministic tie handling and configurable minimum game count; avoid leaking private profile fields.

Acceptance: win/loss/draw rating fixtures pass; duplicated finalization cannot change rating twice; new users see empty history and starting rating clearly identified; users cannot directly edit ratings.

### 5.10 Reporting and basic administration

FR-090: Report player or match with reason and optional evidence text; enforce rate limits and access control. FR-091: Authorized moderators see review queue, relevant evidence and previous actions. FR-092: Admin can suspend accounts, restore accounts and assign roles with audit records; no silent editing of competitive outcomes. Any correction requires a documented, audited workflow. FR-093: Detect basic anomalies such as illegal command attempts, excessive requests and repeated suspicious pairing patterns; do not treat engine agreement alone as proof of cheating.

Acceptance: regular users cannot access moderator endpoints; suspension prevents new competitive play; serious sanctions require recorded human review and an appeal/contact path. No invasive device surveillance in MVP.

### 5.11 Tournaments (P1)

FR-100: Organizer creates a free-entry event with title, description, rules, format, time control, capacity, eligibility, registration deadline and start time in explicit timezone. FR-101: Players register, cancel before deadline and check in; enforce eligibility and capacity transactionally. FR-102: Support one tested initial format (proposed single-elimination), documented bye and tie-break policy; Swiss and arena deferred until tested. FR-103: Generate pairings, game links, standings and results from verified game records; handle no-shows and disputes. FR-104: Organizer publishes final results and downloadable participation certificates with verification IDs. FR-105: College team membership is optional and verified through privacy-preserving organizer workflow; no public student ID documents. FR-106: Sponsor branding and optional prizes require confirmed funding and legal review; no in-app payment or wagering flow.

Acceptance: test a 32-player event, duplicate registrations, capacity race, bye, forfeits and disputed results; players cannot edit standings; organizer access scoped to own event. Certificate content uses actual participation records.

### 5.12 Learning and spectating (P1/P2)

FR-110 (P1): Puzzles from original or appropriately licensed datasets with validated solutions and feedback. FR-111 (P1): Post-game browser Stockfish analysis with evaluation and best moves; documented heuristic for mistake labels, no fabricated accuracy values. FR-112 (P1): Public opted-in game spectating with read-only state; delay or restrict ranked views to reduce assistance. FR-113 (P2): Opening/endgame practice, regional-language rule-based explanations and progress tracking. FR-114 (P2): Friend lists, clubs, moderated social features and separately specified chess variants.

Acceptance: analysis cannot be requested for an active rated game through normal product flows; puzzle solution paths are legal; spectator cannot submit moves; training progress does not affect competitive rating. External assistance cannot be fully prevented and must not be claimed impossible.

## 6. Screen inventory

| Route (proposed) | Screen | Priority |
|---|---|---|
| / | Public landing | P0 |
| /login, /register | Authentication | P0 |
| /onboarding | Handle setup | P0 |
| /home | Player dashboard | P0 |
| /play/online | Queue and time controls | P0 |
| /play/bot | AI setup and game | P0 |
| /play/local | Local game | P0 |
| /play/friend | Create/join invitation | P0 |
| /invite/[token] | Invitation landing | P0 |
| /game/[id] | Live online game | P0 |
| /games/[id] | Completed game and replay | P0 |
| /history | Match history | P0 |
| /profile/[handle] | Public profile | P0 |
| /leaderboards | Ratings | P0 |
| /settings | Preferences and account controls | P0 |
| /help, /privacy, /terms | Support and policy pages | P0 |
| /admin | Restricted moderation/admin | P0 |
| /tournaments, /tournaments/[id] | Event discovery and details | P1 |
| /organizer | Event management | P1 |
| /puzzles, /analysis, /watch | Learning and spectators | P1 |

Route names are proposals; FRONTEND_PRD.md will specify page layouts and responsive behavior. Deep links must work on direct navigation. Static export versus server runtime routing must be resolved before selecting a deployment configuration.

## 7. User journeys

1. Guest → landing → bot/local setup → legal game → result → optional registration.
2. New player → sign-in → unique handle → dashboard → online queue → matched → game → result → history.
3. Friend challenge → create casual invitation → share link → friend signs in → joins → game → optional rematch.
4. Network interruption → connection warning → reconnect → authoritative resync → continue or terminal result.
5. Player report → select reason → submit → confirmation → authorized moderator review → recorded decision.
6. P1 event → discover → register → check in → pairings → play → verified standings → certificate.

## 8. Non-functional requirements

| ID | Requirement / measurable beta target |
|---|---|
| NFR-01 | Responsive at 360px and above; board remains usable without horizontal overflow |
| NFR-02 | Keyboard-operable core controls, visible focus, meaningful accessible labels and non-color-only status indicators; target WCAG 2.2 AA where applicable |
| NFR-03 | Measure p95 move acknowledgement under 500ms on a warm server in representative regional-network tests; record results rather than promise SLA |
| NFR-04 | Initial load test with 20 concurrent games on chosen free-tier environment; scale only after measured headroom |
| NFR-05 | No accepted illegal moves, unauthorized actions or duplicate final results in release test suite |
| NFR-06 | HTTPS/WSS, secure session handling, input validation, origin allowlist, rate limits and least privilege |
| NFR-07 | Supabase RLS on exposed tables; server validates all sensitive writes; no credentials in logs or repository |
| NFR-08 | Minimal personal data; clear privacy notice, account deletion workflow and defined retention/anonymization policy |
| NFR-09 | Structured logs for errors and game transitions without sensitive tokens; observable quota and capacity usage |
| NFR-10 | Document outage behavior, backups and recovery; test service restart and client reconnect |
| NFR-11 | Zero new cash spend; no paid API calls or automatic paid-tier upgrades |
| NFR-12 | Original branding, licensed assets and dependency license compliance, including Stockfish redistribution |

Performance and capacity numbers are proposed targets, not measured results. Free-tier cold starts and interruptions are explicitly permitted limitations of beta, provided the interface handles them honestly.

## 9. Technical constraints and logical data model

Proposed stack: Next.js, TypeScript, Tailwind CSS, shadcn/ui, React Chessboard, Chess.js, Stockfish Web Worker, Node.js/Express, Socket.IO, Supabase PostgreSQL/Auth. Use one game server with in-memory queues initially; no Redis dependency until justified. Durable authoritative match progress and transactional results belong in persistent storage. If persistence is unavailable, fail safely rather than claim success. Cloudflare Pages or another verified free-compatible frontend and Render or another verified WebSocket-capable free backend are candidates, not guaranteed selections. Verify current terms, quotas, runtime and commercial use before deploying.

Logical entities: profiles, roles, player_preferences, games, game_participants, game_moves, ratings, rating_events, invitations, reports, moderation_actions, audit_events; P1 tournaments, tournament_registrations, pairings, college_groups, memberships, certificates, puzzles and puzzle_attempts. DATABASE_SCHEMA.md must specify keys, constraints, RLS and retention. API_SPECIFICATION.md and SOCKET_EVENTS.md must define versioned contracts, idempotency and errors.

## 10. Analytics and validation

Collect minimal first-party events: registration completed, queue joined/cancelled/matched, game started/completed/aborted, bot game started, reconnect success/failure, tournament registered/checked in (P1). Do not collect private board analysis or personal information without necessity. Define metrics consistently and avoid paid analytics.

| Metric | Initial target (not achievement) |
|---|---|
| Registered users | 100 |
| Founding event registrations | 32 from at least two colleges |
| Actual founding event participants | 20+ |
| Organizer interviews | 10 |
| Median queue wait during scheduled sessions | Under 10 seconds, subject to validation |
| Weekly retention | Measure cohorts; no baseline yet |
| New cash spend | ₹0 |

Validate in parallel with development via interviews and a free pilot event using an existing platform if necessary. Do not treat registration as active usage or proposed colleges as confirmed partners.

## 11. Business and compliance boundaries

All planned player features remain free: no subscriptions, paid unlocks, deposits or wagering. Initial tournaments have no player entry fees. The earlier ₹10 entry / ₹18 winner payout model is out of scope; no payment, balance, withdrawal or player-funded prize implementation. Sponsor-funded prizes and any future commercial services require separate founder approval, funding and qualified legal review. No legal clearance is assumed. Donations, sponsorships and optional institutional services are possible future models, not validated revenue.

Protect minors and personal information; publish appropriate policies before public access. Do not request government IDs or student document uploads in MVP. No unlicensed scraping of competitor puzzles, artwork or user data. Terms and privacy notices require review, not fabricated legal guarantees.

## 12. Delivery sequence and acceptance gates

| Gate | Deliverable | Exit condition |
|---|---|---|
| G0 | Documentation and project setup | Core docs approved; dependencies and free limits checked |
| G1 | UI, authentication and local chess | Accessible pages; rules tests pass; actual auth tested |
| G2 | Browser bots | Legal games, worker lifecycle and failure tests pass |
| G3 | Online multiplayer | Two-client tests, authoritative clocks, reconnection and race tests pass |
| G4 | Private rooms, ratings and history | Permissions, persistence and idempotency tests pass |
| G5 | Safety and public beta | Reporting, moderation, security, load, recovery and policy checks pass |
| G6 | P1 competition expansion | Pilot demand evidence and tested tournament workflow |

No fixed launch date is promised. Track requirements by ID in PROGRESS.md; mark completed only after verification. Block deployment if security, rules correctness, legal requirements or cost controls fail. Use actual test evidence rather than screenshots alone.

## 13. Risks and mitigation

| Risk | Mitigation |
|---|---|
| Empty lobby | Narrow queues, scheduled play, transparent bot option |
| Free-tier outages and quota exhaustion | Limits, graceful errors, durable progress, no automatic upgrades |
| Cheating and collusion | Server validation, anomaly review, reporting and appeals |
| Incorrect game results | Serialized authoritative state, idempotent transactions, edge-case tests |
| Weak differentiation | College organizer interviews and pilot events |
| Founder time constraints | Narrow P0 scope, milestone review, avoid speculative features |
| Privacy and licensing | Minimize data, audit dependencies and asset rights, review policies |

## 14. Open decisions and assumptions

Working brand name and hosting choices remain unverified. Confirm authentication method, initial public queue presets, rating parameters, exact draw and timeout policy, age eligibility, retention policy, tournament format, deployment architecture and organizer roles before affected implementation. Proposed targets and screen routes may change after testing. This PRD does not authorize paid services, real-money games or public launch without review.

## 15. Instructions for Antigravity

Read PRODUCT_OVERVIEW.md, this PRD and the approved MVP_SCOPE.md and AGENTS.md before implementation. Implement only the approved phase; consult architecture, schema and API contracts when available. Do not silently choose a conflicting stack or expand scope. Use real state and explicit empty/error states, not fabricated production content. Maintain test coverage and update PROGRESS.md with changed files, requirement IDs, test results, known limitations and next steps. If a required specification is missing, record the decision needed before making irreversible security, payment or infrastructure changes.

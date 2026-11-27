# ChessMuse — 30-Day Development Roadmap

Version 1.0 | Status: proposed execution plan | Stage: idea / pre-MVP
Owner: Founder | Delivery model: bootstrapped, zero-budget, web-first

## 1. Objective and constraints

Deliver a tested, responsive standard-chess MVP in 30 calendar days from the actual development start, subject to release gates. The primary outcome is reliable chess gameplay, not feature count. Acquire evidence of demand from real college players while building. Target 100 registered beta players and a separate free-entry pilot tournament with 32 actual participants from at least two colleges. These are targets, not existing traction or guarantees.

Non-negotiable: ₹0 incremental development and hosting spend; all player features free; no paid APIs, billing upgrades, custom domain, subscriptions, wallet, wagering or payouts. Use existing hardware and internet. If free capacity or deployment compatibility fails, deliver a local/private prototype instead of purchasing services or weakening security.

## 2. Source documents and precedence

Read AGENTS.md and all twelve preceding documents. MVP_SCOPE.md controls inclusion; SRS.md supplies acceptance targets; GAME_STATE.md defines gameplay; DATABASE_SCHEMA.md defines data invariants; ARCHITECTURE.md and TECH_STACK.md guide implementation; DESIGN_SYSTEM.md and FRONTEND_PRD.md guide UI; ZERO_BUDGET.md controls spending. PRD.md and PRODUCT_OVERVIEW.md supply product context. This roadmap determines sequence, not new requirements. Record contradictions in PROGRESS.md and ask the owner to resolve them before implementing affected functionality. Do not silently override an earlier decision.

## 3. Delivery gates

| Gate | Days (target) | Deliverable | Exit evidence |
|---|---|---|---|
| G0 | 1–3 | Repository and verified tooling | Clean installation/build, decision log, free-hosting checks, owner approval |
| G1 | 4–9 | Responsive UI, auth, same-device chess | Rules fixtures, authentication and mobile tests pass |
| G2 | 10–12 | Browser Stockfish | Three presets, legal responses, cancellation and error tests pass |
| G3 | 13–19 | Online casual human 1v1 | Two independent clients, clock, concurrency, recovery tests pass |
| G4 | 20–24 | Invitations, ranked games, profiles/history | Authorization, rating exactly-once, replay tests pass |
| G5 | 25–30 | Tested beta | Security, moderation, quota, load and licensing checks; explicit deployment approval |
| G6 | After MVP | Tournaments and learning modules | Separate approved scope and evidence of demand |

Days are estimates. Failed gates block dependent work and public release claims. The owner approves each gate before the next begins. Independent local investigation is allowed while blockers are resolved. No claim of production readiness based on screenshots alone.

## 4. Daily implementation plan

| Day | Work | Deliverable / verification |
|---|---|---|
| 1 | Read documents; inspect repository without changes; check Node/npm/Git and disk space | G0 plan, missing-file list, conflicts and risk register |
| 2 | With approval scaffold npm workspaces: apps/web, apps/server, packages/contracts, packages/chess-domain | Clean install, lint/typecheck/build scripts, README, PROGRESS.md, .env.example, .gitignore |
| 3 | Verify dependency compatibility and licenses; free deployment spike; decide dynamic-route strategy and auth options | Minimal frontend/backend connectivity and documented provider limits; G0 review |
| 4 | Implement shared design tokens, typography, responsive shell, navigation | Mobile/desktop layout and accessible navigation |
| 5 | Landing page, dashboard and game-mode selection | Real navigation; honest empty states; no fake statistics |
| 6 | Supabase auth, onboarding, profile bootstrap, protected routes | Session expiry, sign-out and unauthorized access tests |
| 7 | Integrate chess.js and board component, select/drag, legal targets and promotion | Standard starting position; legal/illegal move fixtures |
| 8 | Local 1v1, clocks, move list, captured pieces, draw and terminal states | Two players on same device; restart; rule edge tests |
| 9 | Responsive gameplay, settings and accessibility; complete G1 regression | Keyboard/touch tests, 360px layout, local game E2E; G1 review |
| 10 | Integrate locally served Stockfish WASM in worker; verify notices and corresponding source obligations | Worker initializes; single-thread fallback; no paid inference |
| 11 | Bot presets, colour choice, move scheduling and cancellation | At least three distinct presets; stale bestmove ignored |
| 12 | Bot game results, error handling, restart and regression | Legal bot responses and worker failure tests; G2 review |
| 13 | Apply reviewed database migrations locally/test environment; build server authentication and contracts | RLS, grants, constraints and token verification tests |
| 14 | Socket.IO gateway, authenticated subscriptions, queue and ready handshake | Two sessions matched; cancel and expiry; no fake opponents |
| 15 | Authoritative game coordinator, game versions and command IDs | Server validates turn, membership and legal moves |
| 16 | Transactional move persistence and broadcast; client state synchronization | Duplicate/stale commands rejected safely; rollback tests |
| 17 | Server clock, increment, deadline and timeout adjudication | Controlled-clock tests; client time cannot alter result |
| 18 | Resign, draw offer/accept/claim, reconnect and snapshot recovery | Terminal state idempotency; disconnect clocks continue |
| 19 | Concurrent move tests, restart abort policy, two-browser online casual E2E | Clear active seats on affected aborted games; G3 review |
| 20 | Private room creation, expiring invitation tokens and rematch | Unauthorized access denied; private games unranked |
| 21 | Implement separate Bullet/Blitz/Rapid Elo categories and eligibility rules | Approved rating parameters; only eligible human matches rated |
| 22 | Atomic finalization, rating events and leaderboard queries | Exactly-once updates under retries and concurrent finalization |
| 23 | Player profiles, match history, PGN/replay and pagination | Real persisted results; private history access tests |
| 24 | Ranked matchmaking, full competitive E2E and G4 regression | Invitations, ratings, history and replay tested; G4 review |
| 25 | Reporting, staff permissions, sanctions and moderation audit | Staff authorization, abuse reporting, basic fair-play policy |
| 26 | Security review: RLS, origins, input schemas, rate limits, secrets, dependencies | Negative tests and vulnerability triage; no exposed privileged keys |
| 27 | Load and failure tests; measure quotas and clock/move latency | Target 20 concurrent games / 40 players; p95 acknowledgement under 500 ms on warm server, or record actual limits |
| 28 | Deployment rehearsal on approved free services; privacy/terms/licensing review | HTTPS/WSS, auth redirects, routing, cold-start and rollback checks |
| 29 | Closed beta with consenting testers; collect bugs and feedback | Real results, no fabricated activity; fix release blockers |
| 30 | Final regression, cost check, owner release review, beta decision | G5 evidence; public beta only with approval, otherwise private/local demo |

## 5. Work routine and progress reporting

Plan one coherent implementation task at a time. Suggested daily allocation: 15 minutes reviewing requirements, 90–150 minutes implementation, 30–60 minutes tests and fixes, 15 minutes recording evidence. Adjust to actual availability; these are proposed time allocations, not a commitment. Keep the repository runnable at the end of each task. Commit small, reviewable changes; never commit secrets or real user exports.

PROGRESS.md must record date, gate, requirement IDs, task status (planned/in progress/blocked/verified), files changed, commands run, actual outcomes, unresolved issues, owner decisions and next action. A test not run is not a pass. Report measured results with environment and test size. Do not erase failed-test evidence; record the fix and rerun result.

## 6. Dependencies and critical path

G0 workspace and compatibility -> G1 rules/UI/auth -> G2 browser bots -> G3 authenticated authoritative multiplayer -> G4 persistence, rating and profiles -> G5 security/capacity/deployment. Database migrations and shared schemas must precede online game persistence. Rating finalization depends on reliable terminal result adjudication and atomic transactions. Public ranked play depends on basic moderation and anti-cheat. Browser bot work is independent of server compute and must remain unranked. The public matchmaking default is Rapid; limit exposed queues when player density is insufficient. Time controls and exact rating policies follow GAME_STATE.md after owner review.

## 7. Testing strategy and release blockers

- Unit: chess rules, castling through check, en passant, underpromotion, repetition, dead position, clock and rating math. Do not assume the rules library alone satisfies every draw/timeout exception.
- Integration: API/socket authentication, authorization, database invariants, duplicate commands, transaction rollback, rating exactly-once and reconnect snapshots.
- E2E: two independent browser sessions, casual/ranked games, private invite, bot/local games, history/replay, mobile controls and moderation access.
- Failure: stale messages, expired tokens, database unavailability, worker crash, server restart and hosting cold start. Abort affected games without rating loss when authoritative timing cannot safely recover.
- Security: secrets scanning, dependency audit, RLS/role checks, origin controls, request limits, input validation and no unauthorized profile/game access.
- Release blockers: incorrect result or clock, illegal move accepted, unauthorized access, duplicate rating, exposed secret, unsafe moderation gap, unresolved critical dependency issue, failed license obligations or potential unapproved charges. Do not ship until resolved or keep the affected feature disabled and re-evaluate the release scope with the owner.

## 8. Zero-budget deployment checkpoints

G0: confirm current free-plan eligibility, quotas, billing controls, authentication email constraints, static/dynamic Next.js route compatibility, WebSocket support and provider terms. Record source links and verification date; no current quotas are asserted by this plan.

G5: confirm no paid subscriptions or automatic upgrades; frontend candidate Cloudflare Pages or compatible free runtime; backend candidate Render; Supabase free database/auth; GitHub repository; browser Stockfish; free subdomains. Use in-memory queues on one server, no Redis. Use bounded queues, payloads, pagination and retention. Avoid clock writes each second. Monitor usage using ZERO_BUDGET.md thresholds (60%, 80%, 90%); restrict new workloads before exceeding limits without corrupting active matches. No prohibited keep-awake tricks. If quotas cannot support a public beta safely, cap access or remain local. Document actual charges (target ₹0).

## 9. Parallel validation and first 100 players

Development should not prevent customer discovery. No college partnership or sponsor is assumed. Target allocation: KLE Technological University 40, SDM College of Engineering 20, KLE Institute of Technology 15, Karnataka University Dharwad 15, local chess communities 10. Obtain permission before using institutional names or logos in public promotional material; describe unaffiliated events accurately.

| Week | Outreach activity | Evidence target |
|---|---|---|
| 1 | Contact 10 organizers and interview prospective players; identify two campus captains | 10 conversations attempted, record actual responses and needs |
| 2 | Share an honest prototype/interest form, recruit testers and chess advisor | 32 pilot registrations across two colleges; one advisor conversation |
| 3 | Run a separate free-entry pilot on an existing suitable chess platform if ready | Aim for 32 actual players; record attendance, feedback and organizer needs |
| 4 | Invite consenting testers to approved ChessMuse beta, schedule Rapid sessions 8–10 PM IST | Target 100 verified registrations; measure active players and matchmaking |

Pilot may use existing chess tools plus a registration form, spreadsheet and free certificate generation. It is not proof of ChessMuse's built-in tournament feature. No cash entry fees or guaranteed prizes. Any sponsored cash prize requires confirmed funding and legal review; default is free participation and recognition. Do not scrape or spam students, collect unnecessary ID documents, or publish private contact details. Obtain opt-in and follow applicable age/privacy rules.

## 10. Success metrics

| Metric | Target or definition |
|---|---|
| Spend | ₹0 incremental spend |
| MVP gates | G0–G5 verified, or explicit blocked status |
| Registrations | 100 unique legitimate completed accounts, target |
| Pilot participants | 32 actual players from two or more colleges, target |
| Matchmaking | Median under 10 seconds during scheduled sessions, hypothesis; report queue abandonment and sample size |
| Match completion | Completed matches / started matches, excluding documented infrastructure aborts; also report abort rate separately |
| Retention | Weekly returning players and seven-day cohort retention, baseline to be measured |
| Performance | 20 concurrent games and p95 move acknowledgement under 500 ms on warm server, test target |
| Fair play | Reports handled with documented human review, not automatic accusations |
| Revenue | No monetization required for this MVP; no revenue claim |

Use anonymized aggregate metrics where practical. Never count bot games as human matchmaking or registrations as attendance. Publish actual numbers even when below targets.

## 11. Risks and contingency decisions

| Risk | Response |
|---|---|
| Free host sleeps or restarts | Display connection status; use recovery/abort policy; cap beta |
| Next.js dynamic route unsupported | Resolve compatible free runtime or approved architecture adjustment at G0 |
| Complex draw/timeout adjudication | Add verified domain fixtures and review with chess advisor before ranked release |
| Small matchmaking population | Scheduled sessions, limited queues, explicit bot alternative |
| Rating abuse or engine cheating | Basic reporting, rate limits, suspicious patterns and human review; no promise of perfect detection |
| Stockfish licensing or worker failure | Verify exact distribution obligations; use compliant assets or block bot release |
| Database quota or migration failure | Test migrations, minimize storage/write volume, pause new workload |
| Founder schedule or competing projects | Protect agreed time blocks; extend schedule rather than skip tests |
| Weak organizer demand | Continue as learning project only if owner chooses; defer expansion |

## 12. Day-30 decision and later releases

Go: all required gates pass, hosting remains free, owner approves and real tester feedback supports beta. Conditional go: limited private beta when capacity is uncertain but all safety/correctness checks pass for the released scope. No-go: unresolved critical correctness, security, legal, license or cost blocker; deliver verified local demo and remaining work list. Do not claim public launch if not deployed.

G6 candidates (not MVP): native tournaments and organizer tooling, college rankings, puzzles, game analysis, spectator mode, learning and regional coaching, variants, clubs and native apps. Prioritize only after retention and organizer needs are measured. All player features remain free. Monetization is a separate decision; wagering is excluded. A proposed validation checkpoint at day 28 reviews attendance, recurring engagement and organizer demand; if insufficient, pause expansion and reassess rather than automatically build more features.

## 13. Initial Antigravity prompt

Read root AGENTS.md and all documents under docs/, including docs/01-product/ROADMAP.md. Inspect the existing repository without modifying it. Identify missing documents, conflicts, tool versions, existing files, proposed workspace structure, free hosting and licensing decisions requiring verification. Produce only the G0 implementation plan and validation commands. Do not install packages, scaffold, deploy, spend money or create gameplay features until I approve the plan. After approval implement G0 only, run checks, create/update PROGRESS.md with actual evidence, and report blockers. Wait for my gate approval before G1. Follow the ₹0 budget and free-to-play policy throughout.

## 14. Final checklist

- [ ] All 13 documents placed at intended paths and read by agent.
- [ ] G0 plan approved; compatibility and budget verified.
- [ ] G1–G4 implementation verified with reproducible tests.
- [ ] G5 moderation, security, licenses, quota and capacity verified.
- [ ] First pilot and outreach outcomes recorded honestly.
- [ ] No payments or wagering functionality.
- [ ] Owner approves deployment or local-only delivery.
- [ ] README and PROGRESS.md reflect actual working features and known limitations.

This roadmap completes the planned documentation baseline, not software development. No deployment, user acquisition, tournament attendance, dependency compatibility or actual performance is established by this file. The 30-day schedule, daily time allocation and acquisition milestones are planning assumptions for owner review.

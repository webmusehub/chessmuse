# ChessMuse — Frontend Product Requirements Document

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed / idea stage / pre-MVP |
| Audience | Antigravity, frontend developers and testers |
| Budget | ₹0 incremental expenditure |
| References | PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md, SRS.md, DESIGN_SYSTEM.md |

## 1. Purpose and scope

Build a responsive, accessible, board-first chess web application. Every visible enabled action must work; data must be genuine. P0 includes public pages, authentication, dashboard, local chess, browser AI, online human matchmaking, private invitations, game history, ratings, replay and basic moderation. Tournaments, college leagues, puzzles, advanced analysis, spectating and AI coaching are P1/P2. No paid player features, wallets, deposits, wagering or payout flows. This is a specification, not evidence of implementation.

MVP_SCOPE governs delivery scope, SRS governs behavior and DESIGN_SYSTEM governs visual decisions. If these documents conflict, record the issue before implementation. The proposed frontend stack is Next.js, TypeScript, Tailwind CSS, shadcn/ui, React Chessboard, chess.js, Stockfish Web Worker, Supabase Auth and Socket.IO client. Confirm package compatibility, licenses and static deployment constraints before locking versions. Do not introduce a paid dependency.

## 2. Visual and layout contract

Use DESIGN_SYSTEM.md as the token source. Default background #0D1017, surface #151A24, raised surface #1E2533, action #6D28D9, accent #A78BFA, text #F4F6FC. Use semantic tokens for all states. Classic Walnut board: light #F0D9B5, dark #B58863. Original wordmark and licensed icons/pieces only. Use system fonts or licensed self-hosted fonts. No third-party asset requests that track users unnecessarily.

Desktop: sidebar 220–240px at 1280px+, main content up to 1440px, game side panel 300–360px when space allows. Tablet: collapsible rail. Mobile: compact header, stacked content and safe-area-aware bottom navigation outside live games. Minimum supported width 360 CSS px. Board remains square and normally capped around 720px. Avoid horizontal page scrolling and fixed controls obscuring the board. Use a compact gameplay shell without promotional distractions. Use keyboard-accessible controls and visible focus, WCAG 2.2 AA as a target, reduced motion and optional audio. All contrasts require verification.

## 3. Routes and access

| ID | Route | Audience | Main action |
|---|---|---|---|
| UI-01 | / | Public | Choose game mode |
| UI-02 | /login | Public | Sign in |
| UI-03 | /register | Public | Create account |
| UI-04 | /onboarding | Signed in | Set unique handle |
| UI-05 | /home | Signed in | Start match |
| UI-06 | /play/local | Public | Start local game |
| UI-07 | /play/bot | Public | Start bot game |
| UI-08 | /play/online | Signed in | Join queue |
| UI-09 | /play/friend | Signed in | Create invitation |
| UI-10 | /invite/[token] | Public entry, signed-in join | Accept invitation |
| UI-11 | /game/[id] | Participants | Play live game |
| UI-12 | /games/[id] | Authorized viewer | Replay completed game |
| UI-13 | /history | Signed in | Review matches |
| UI-14 | /profile/[handle] | Public allowlisted fields | View profile |
| UI-15 | /leaderboards | Public | Browse rankings |
| UI-16 | /settings | Signed in | Update preferences |
| UI-17 | /help, /privacy, /terms | Public | Read support/policy |
| UI-18 | /admin | Authorized staff | Review reports |

Additional authentication callback/recovery routes only when configured. Future routes /tournaments, /organizer, /puzzles, /analysis and /watch are not part of P0 navigation. Route names are logical proposals; verify deep links on free hosting. If static export cannot support arbitrary IDs, use a documented static-shell routing alternative or approved compatible free runtime. Never assume server-only Next.js APIs work on static hosting.

## 4. Public landing page (UI-01)

Header: original ChessMuse wordmark, Play, Leaderboards, Help, Sign in and Create account. Hero: “Play. Learn. Compete. Free.” with original decorative board illustration (not a fake live match). Main CTA Play Online routes signed-in players to queue setup and guests to login with a safe return path. Secondary CTA Play vs Bot opens guest setup. Four mode cards: Online 1v1, AI Bot, Friend Challenge, Local Chess. Each card describes account and connectivity requirements. Secondary section explains standard chess, ratings and free access. Footer links to help, terms, privacy and license notices. No fake testimonials, player counts, sponsor logos or launch claims. Before public launch, label development preview appropriately.

Acceptance: all navigation works at 360px and desktop; guest can reach bot/local mode without signup; no unimplemented links presented as available.

## 5. Authentication and onboarding (UI-02–04)

Sign-in form: configured identity method, email/password fields only if supported, password visibility, safe validation and loading submit. Registration: configured identity method, terms/privacy links, clear email verification state if used. Recovery only when the configured service supports it. Do not imply email was sent if delivery failed. Use neutral errors that avoid exposing whether another account exists. No passwords or access tokens in logs, URLs or app state persisted by custom code. Use official auth SDK session storage and documented security guidance.

Onboarding: unique handle field, availability check with debounce, display name if supported, optional avatar fallback to initials. Server validates and enforces uniqueness. Proposed handle format: 3–24 ASCII letters, digits and underscores; confirm against schema. No unnecessary date of birth, college ID or phone collection. Eligibility policy is a launch blocker. Preserve safe internal intended route on sign-in, especially invitation links; reject open redirects. On sign-out clear private cached data and disconnect authenticated sockets. Handle expired session and account suspension with clear messages. During an active game explain that signing out does not pause the clock.

Acceptance: invalid input, expired session, duplicate handle, refresh, logout and protected route tests pass; privileged role cannot be assigned by UI.

## 6. Player dashboard (UI-05)

Greeting and account menu; play mode grid with four cards; rating summary by supported pool; recent completed matches; active match recovery card only if server confirms active game. New user sees starting rating labelled provisional if applicable, zero recorded games and an invitation to play. No invented wins, ranks or matchmaking statistics. Show current public queue configuration from server, not hardcoded availability. Optional announcement area only for real events. Mobile prioritizes Play Online, Bot, Friend and Local buttons before stats. Each async region independently handles skeleton, empty, unavailable and retry states. Do not block local modes when online backend is sleeping.

## 7. Shared board and game shell

Components: ChessBoard, PlayerStrip, ChessClock, GameStatus, ConnectionBanner, MoveList, CapturedPieces, PromotionDialog, GameActions, ResultPanel, ReplayControls and BoardPreferences. Shared presentational board receives a position and legal actions; mode-specific controller owns state. Standard starting position, white queen d1 and black queen d8, h1 light. White orientation default; online board faces assigned color, with flip control. Click/tap select and destination; optional drag/drop; keyboard arrows for focus and Enter/Space for selection. Legal destinations, last move, check and selected square use distinct shapes or labels as well as color. Preserve focus after accepted moves. Promotion offers queen, rook, bishop, knight; cancellation does not commit move; online clock continues.

Desktop: opponent strip above board, player strip below, status/history/actions alongside. Mobile: status, opponent, board, player, actions, expandable history. Clock digits tabular, active turn indicated with text; low time warning optional sound. Do not announce every second to screen readers. Move list displays SAN in numbered pairs. Replay inspection never mutates live state; show Return to live and disable live inputs while inspecting. Captures and check indicators derive from accepted game state. End panel uses confirmed result and reason. Prevent post-terminal commands.

Game actions vary by mode: resign, draw offer/accept/decline/claim when eligible, flip, sound, restart (local/bot), rematch (online), report. No undo in online play. Confirm destructive actions; dialogs do not pause rated clocks. No engine assistance or suggested best moves in active human games.

## 8. Local chess (UI-06)

Setup: local player labels, optional clock preset or untimed, Start game. No authentication. Both players alternate on same device. Offer flip, optional auto-flip preference, local-only undo and restart confirmation. Undo restores full prior position, clock, history and adjudication state. Complete standard rules consistent with SRS. Show check, outcome and applicable draw controls. On reset create clean local state. After required assets load, local play works without network; reopening offline is not promised without separately tested caching. Local data never affects online rating or public statistics. If local storage fails, continue in memory and disclose persistence limitation.

Acceptance: two users complete a game offline after assets load, all four promotions work, restart resets state, illegal move rejected, no server write for guest local matches.

## 9. AI bot mode (UI-07)

Setup: clearly labelled AI opponent, Beginner / Intermediate / Advanced, choose White / Black / Random, optional timer or untimed. Difficulty names are not calibrated Elo ratings. Start only after worker ready; show download/loading state and retry on initialization failure. Run Stockfish off main thread; use game/request generation IDs to ignore stale responses. Engine receives current position and returns move; validate before applying. If engine returns illegal move or fails, show recoverable error and do not invent opponent move. Cancel pending computations on restart, navigation or terminal state. If timed game, explicitly communicate clock behavior during engine setup and failures. Engine assets served with license/source notices as required. No LLM or paid API. No rating changes.

Acceptance: three presets operate on representative devices; board responsive while thinking; worker failure/retry and restart during computation tested; no bot impersonation of real players.

## 10. Online setup and matchmaking (UI-08)

Select Ranked/Casual and supported time control. Display Rapid 10+0 initial public queue; Bullet 1+0 and Blitz 3+2 only available when enabled by server. Explain base and increment. Show signed-in handle, current pool rating, connection readiness. Join button disabled until valid session and server ready. Queue state machine: idle → connecting → joining → queued → matched, with cancelling, error and disconnected branches. Elapsed wait uses actual join time; no guessed opponent counts or countdown. Cancel waits for authoritative acknowledgement; if match wins race, navigate to match instead of claiming cancellation. Retry uses fresh command identity according to protocol. Prevent duplicate queue joins and self-matching. Offer labelled bot alternative or friend challenge after explicit cancellation or server confirmation of removal. Never silently redirect to a bot. Restore queue/match state after reconnect by requesting server status; do not infer from stale local flags.

Acceptance: two sessions get same match once, repeated click produces one entry, cancellation/match race resolves deterministically, backend cold start shows truthful connecting state.

## 11. Private invitations (UI-09–10)

Host selects supported clock, creates casual room, receives expiring invite link, copies through clipboard with fallback selectable text, sees waiting state and expiration. Host can cancel before start. Join route shows minimal allowed room metadata; never reveal participant private fields. Guest signs in then returns to same valid invite. Join requires distinct authenticated account and server acceptance. Show full, expired, revoked, invalid, already joined and connectivity error states. Third user cannot enter game. Avoid token leakage via analytics, referrers or logs; use appropriate referrer policy and no third-party content on invite route. Share URL only through explicit user action. Start game when server confirms both participants according to room policy. Do not change time control after join without new invitation.

## 12. Live online game (UI-11)

Server is authoritative for participants, colors, position, move sequence, clocks, result and rating eligibility. On route open fetch authorized snapshot before enabling board. Subscribe to game updates; apply only next expected sequence or resync on gap; ignore duplicates/older events. Maintain confirmed state separate from pending move animation. Proposed conservative MVP: one move command in flight; show pending indicator without permanently mutating confirmed state. Command includes game ID, unique command ID, expected sequence and requested move/promotion as specified by future API contract. On rejection restore confirmed board and show reason; retry only using documented idempotency rules. Never send client FEN, result or elapsed time as authority.

Clock UI interpolates server snapshot using monotonic local elapsed time and synchronization data. Display may reach zero but result remains pending until confirmed by server. Refresh/reconnect requests full state; clock continues online. Connection states: connecting, ready, reconnecting, offline, resyncing. Disable move submission when state is not safe to use; retain last confirmed board with stale indicator. Never treat opponent disconnect as automatic win. On server interruption follow authoritative abort/recovery policy. On tab visibility changes resync; avoid duplicate sockets and timers. No background engine analysis during online play.

Result panel: win/loss/draw/aborted, reason, confirmed rating change only when available; distinguish pending finalization from zero delta. New match routes to queue configuration. Rematch request shows pending/declined/accepted/expired states; mutual consent creates new game ID. Leave page requires warning about active clocks, not automatic resignation. Re-entry restores existing match.

## 13. History, replay, profiles and rankings (UI-12–15)

History: paginated completed authorized matches; date, opponent, mode, result, time control, rating delta if applicable. Filter by result and pool; reset pagination when filter changes; empty/error/loading states. Do not present local guest games as persisted online matches. Replay: initial position, first/previous/next/last, move selection, flip, PGN export generated from actual game record; validate malformed history and display failure rather than invent moves. No advanced analysis in P0.

Profile: public handle, approved display name/avatar, real rating summaries, wins/draws/losses and approved recent matches only. Never show email or internal account identifiers. Own profile includes edit link; other profile includes report action where authorized. Unknown/suspended profile follows documented visibility policy. Leaderboard: eligible real players by supported pool, rank, handle, rating, games if allowed, deterministic server order and pagination. Show eligibility/minimum games policy once confirmed. Do not rank a player merely because starting rating exists. Rating values and changes are read-only and server-derived.

## 14. Settings, help and moderation (UI-16–18)

Settings: permitted profile fields, board theme (Classic Walnut first), sound toggle, orientation preference, reduced motion, account sign-out and support/privacy controls. Persist account preferences only to authorized endpoint; guest preferences local. Show saved state only after confirmation; rollback or retry on failure. Account deletion/export flows must follow approved retention policy; do not offer nonworking controls.

Help: explain game modes, connection behavior, fair play, draw policy, reporting and contact channel. Terms/privacy content requires owner review before public launch; do not claim legal compliance or invent contact details. Report dialog: reason, optional evidence text, match reference if relevant, submit once, confirmation and rate limit feedback. No public disclosure of report details.

Admin: server-authorized moderator/admin routes, report list with filters, detail with authorized evidence, reason entry, review decision, suspend/restore if role permits, audit records and appeal guidance. Role assignment admin-only and separately confirmed. No editing results or ratings directly. Handle unauthorized routes with safe forbidden screen; do not fetch protected data before authorization. All moderation changes require server confirmation; do not optimistically claim a ban. Human review for serious sanctions, no automatic guilt from engine similarity.

## 15. Component and state architecture

Suggested feature folders: app (routes/layouts), components/ui (primitives), components/layout, features/auth, features/dashboard, features/chess, features/local, features/bot, features/matchmaking, features/invitations, features/live-game, features/history, features/profile, features/leaderboard, features/moderation, lib/api, lib/socket, lib/auth, lib/config, styles and tests. Final repository layout follows ARCHITECTURE.md. Use shared typed schemas and a single configuration source for presets. Keep board rendering separate from online transport and local rules controller. Do not duplicate rule engines or rating algorithms in UI. Prefer React local state for ephemeral UI and a small explicit reducer for game/queue lifecycle. Server data cache must scope by identity; clear on sign-out. Abort stale HTTP requests and detach listeners on cleanup. No secrets in client bundles or NEXT_PUBLIC variables. Public auth keys only as intended by provider; never service-role keys.

## 16. Async states, accessibility and performance

| State | UI requirement |
|---|---|
| Loading | Dimension-matched skeleton or labelled spinner; prevent duplicate action |
| Empty | Explain absence; offer valid next action |
| Offline | Preserve local play; identify unavailable online functions |
| Cold start | Show connecting and retry; no fake readiness |
| Forbidden | Explain access restriction without leaking data |
| Rate limited | Respect retry interval when provided |
| Stale game | Show last confirmed position, disable commands until resync |
| Unexpected failure | Safe message, retry or return path, no raw stack trace |

Use accessible dialogs with focus trap/restore, semantic landmarks, labeled controls, live regions for important game events, keyboard navigation, contrast tests and no color-only states. Touch targets aim 44px where practical outside board geometry. Use responsive board sizing and accessible square names (piece/color/coordinate). Avoid horizontal overflow. Lazy-load Stockfish only on bot route, split heavy game bundles, compress original assets, use no paid analytics. Prevent unnecessary full-board rerenders every clock tick. Test representative low-end mobile and slow network. Warm-server latency target p95 under 500ms and initial 20 concurrent games are SRS targets, not guarantees. Measure before public beta.

## 17. Frontend delivery gates and acceptance tests

| Gate | Deliverable | Required evidence |
|---|---|---|
| G0 | Token setup, route plan, compatibility check | Build/lint/typecheck, license and free hosting notes |
| G1 | Shell, auth, dashboard, local chess | Guest and account paths; local rules; 360px screenshots |
| G2 | AI bot | Worker lifecycle, three presets, failure/retry |
| G3 | Online queue and live game | Two authenticated browser contexts; legal/illegal moves; reconnect and clock races |
| G4 | Invites, rating, history, profiles | Expiry, third-user rejection, real results, replay and PGN |
| G5 | Moderation and public beta | Role tests, accessibility, quota/deployment checks and smoke tests |
| G6 | Future expansion | Separate approved scope; not required for MVP |

Minimum automated and manual checks: keyboard-only local match; four promotion choices; castling and en passant; checkmate and supported draws; orientation correct; 360/768/1280px layouts; invalid auth and session expiry; new account empty dashboard; bot worker cancellation; duplicate queue click; cancel/match race; private invite expiry; third-party unauthorized game access; duplicate/out-of-order move events; reconnect after network loss; timeout confirmation; mutual rematch; replay immutability; rating display after finalization; admin access denied for player; report submission errors; free hosting deep links and cold start. Use isolated fixtures explicitly labelled test data; never production fake data. Record test result, requirement ID and known limitation in PROGRESS.md. Do not mark visual mockups as functional features.

## 18. Future screens and exclusions

P1 tournament discovery/detail, organizer dashboard, registration, standings and certificates; P1 puzzles, post-game analysis and spectator mode; P2 coaching, variants, clubs and native apps. These require separate specifications. Free-entry tournaments only; sponsor-funded prizes require eligibility and legal review. No cash-entry matches, payout screens, paid APIs or subscriptions in MVP. No unmoderated public chat. Future teasers, if any, must be non-interactive and clearly labelled. A founding pilot may use external free tools before built-in tournaments ship.

## 19. Antigravity implementation instructions

Read all five referenced documents before editing. Implement one gate at a time; show actual code changes, tests and unresolved decisions. Use design tokens, reusable components and genuine backend data. Do not silently change stack, add paid services, fake statistics, bypass auth or implement later features. Development fixtures must be separated from production builds. Verify dependency APIs and licenses against installed versions. Do not claim production readiness without end-to-end tests and free-tier verification. Update PROGRESS.md with files, requirement IDs and next gate. Stop and record blockers for unresolved authorization, clock adjudication, routing, privacy or infrastructure decisions rather than fabricating behavior.

Open decisions: exact authentication methods, public profile fields, handle constraints, rating eligibility, clock/draw policy, final API/socket payloads, supported browsers, deployment runtime and logo assets. This document uses proposed route names and component names, not finalized backend contracts. All player features remain free and initial expenditure target remains ₹0.

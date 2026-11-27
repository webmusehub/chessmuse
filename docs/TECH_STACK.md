# ChessMuse — Technology Stack and Dependency Standards

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed, idea stage / pre-MVP |
| Budget | ₹0 incremental expenditure |
| Audience | Antigravity and developers |
| References | PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md, SRS.md, DESIGN_SYSTEM.md, FRONTEND_PRD.md, ARCHITECTURE.md |

## 1. Purpose and governing constraints

Define the technology choices, dependency boundaries, installation workflow and verification gates for ChessMuse. This is a technical proposal, not evidence that software has been installed, deployed or tested. MVP_SCOPE defines the release boundary; SRS defines behavior; ARCHITECTURE defines service ownership; DESIGN_SYSTEM and FRONTEND_PRD govern presentation. Escalate conflicts rather than silently changing them.

All player features are free. No payment gateway, subscriptions, wagering, paid AI APIs, paid infrastructure or automatic paid upgrades. Use existing hardware and internet connectivity. Free service quotas are not a guarantee of unlimited capacity. Built-in tournaments, puzzles, advanced analysis and community features remain later-release work. Do not install dependencies for features outside the current gate.

## 2. Stack decision matrix

| Layer | Selected candidate | Reason / boundary |
|---|---|---|
| Runtime | Node.js supported LTS | Common browser build and server tooling; pin exact tested release |
| Package manager | npm workspaces | One lockfile, no extra monorepo orchestrator |
| Language | TypeScript strict mode | Shared contracts; runtime validation still mandatory |
| Web framework | Next.js + React | Responsive routes and component ecosystem; deployment spike required |
| Styling | Tailwind CSS | Token-based responsive design; use matching framework integration |
| UI primitives | shadcn/ui, selectively | Source-owned accessible components; verify each component |
| Icons | lucide-react | Consistent original interface; license notices |
| Chessboard | react-chessboard | Presentation and interaction only |
| Chess rules | chess.js | Shared standard-chess legal-move adapter |
| Computer opponent | Stockfish WASM in Web Worker | No per-move hosted AI charges |
| HTTP server | Express | REST endpoints and health checks |
| Live transport | Socket.IO server/client | Rooms, acknowledgements, reconnect transport |
| Validation | Zod | Validate untrusted commands, configuration, API payloads |
| Database | Supabase PostgreSQL | Durable transactional state, history, ratings and RLS |
| Identity | Supabase Auth | Identity/session handling, server verification |
| Matchmaking | In-memory Map/queue | One authoritative server instance; no Redis |
| Browser persistence | IndexedDB or bounded localStorage | Local games/preferences only; not authoritative online state |
| Testing | Vitest, Testing Library, Playwright | Domain, component and browser integration tests |
| Quality | ESLint, Prettier, TypeScript | Consistent code and static checks |
| Source control | Git + GitHub | Versioned code, migrations and documentation |
| Web hosting | Cloudflare Pages static export or compatible free runtime | Candidate only; route/auth/header compatibility required |
| API hosting | Render free service candidate | WebSocket, cold start, limits and recovery spike required |
| Development agent | Antigravity | Free entitlement/limits only; no paid model requirement |

## 3. Version and compatibility policy

Do not guess current package versions or assume latest packages work together. At G0, inspect official release notes, package peer dependencies, supported Node versions, security advisories and license files. Choose a supported Node LTS accepted by all selected hosts; commit `.nvmrc` or equivalent and `engines` in the root package. Pin npm version in developer setup notes. Record exact resolved versions and release date in PROGRESS.md; commit package-lock.json. Use `npm ci` in CI and clean installs. Prefer stable releases; no prerelease versions without documented reason.

Check compatibility of Next.js/React/react-chessboard, Tailwind/PostCSS/shadcn, Express/types, Socket.IO client/server, Supabase SDK, Vitest and Playwright. Pin engine JS, WASM and network weights as a matched distribution; never mix assets from different builds. Test clean install, build, startup, browser interaction and a two-session match before declaring compatibility. No `--force` or `--legacy-peer-deps` to conceal conflicts. Upgrade one related group at a time, run regression tests and retain rollback instructions.

Example discovery commands (not executed here):

```bash
node --version
npm --version
npm view next engines peerDependencies
npm view react-chessboard peerDependencies license
npm view chess.js version license
npm view socket.io version engines
npm view @supabase/supabase-js engines
npm audit --omit=dev
```

Package registry metadata is a starting point, not a substitute for reviewing upstream licenses and actual release artifacts. No claim that any specific release is currently secure or supported is made in this document.

## 4. Repository and workspace setup

Use the repository layout in ARCHITECTURE.md. Root is private and has workspaces `apps/*` and `packages/*`. Assign package names `@chessmuse/web`, `@chessmuse/server`, `@chessmuse/contracts`, `@chessmuse/chess-domain`. Keep dependency declarations in the package that actually imports them. Shared packages must not import server-only modules or secrets.

```text
ChessMuse/
  apps/web/                  # Next.js app, components, engine worker
  apps/server/               # Express + Socket.IO, game modules
  packages/contracts/        # runtime schemas and transport types
  packages/chess-domain/     # pure rule/clock/rating logic
  supabase/migrations/       # SQL migration history
  supabase/tests/            # policies and transaction tests
  docs/                      # product and engineering specifications
  package.json
  package-lock.json
  .env.example
  .gitignore
  AGENTS.md
  PROGRESS.md
  README.md
```

Create directories and manifests before using workspace-specific install commands. If using create-next-app or shadcn CLI, inspect the generated files and dependencies; preserve existing documentation and root lockfile. Do not scaffold over existing work. Use one package manager throughout. Root scripts should delegate to workspaces; `dev:web`, `dev:server`, `build`, `lint`, `typecheck`, `test`, `test:e2e` must correspond to actual implemented commands. Do not claim a script works before running it.

## 5. Frontend implementation choices

Use Next.js App Router logical page structure and TypeScript. Prefer client components only where browser interactivity is needed: board, local state, clocks, Socket.IO and worker integration. Use static components for public content. Keep domain state outside presentation. Use CSS custom properties from DESIGN_SYSTEM, Tailwind utilities and selectively generated shadcn primitives. Use system fonts by default and local licensed assets. Avoid external font calls, paid UI kits, copied competitor assets and remote image dependencies.

React state/reducer and context are sufficient initially; do not add Redux or a query library until a measured need. Keep one authenticated socket per active app session, with explicit lifecycle cleanup and listener removal. Avoid creating a socket per component. Use runtime schema validation at API boundaries. Distinguish local, bot and online controllers; online UI submits intent and renders confirmed server state. Optimistic highlights may be used but must not become authoritative positions. Handle pending, stale, loading, error and offline states.

### Deployment-sensitive routing

Next.js static export cannot emit an unbounded set of dynamic game/profile/invite paths at build time. G0 must prove one of these options: (A) free compatible Next.js runtime supporting actual dynamic routes, or (B) static route shells such as `/game?id=...`, `/profile?handle=...`, `/invite?token=...`, with validated query parameters and documented route mapping. Do not assume arbitrary dynamic paths work on Pages. Test direct navigation, reload, sharing, browser back, expired invites, auth callbacks and invalid identifiers. If adopting B, update logical route references with a recorded architecture decision. Avoid server actions and other server-only Next.js features in static builds; all mutations go through the separate API. Do not add a paid runtime to resolve this issue.

## 6. Chess rules and rendering

Use chess.js behind a domain adapter that accepts an explicit position/history and returns validated move and resulting state. Use the same version on browser and server. The board component is not a chess arbiter. Retain move history, castling rights, en passant state, turn and move counters; FEN alone does not preserve full repetition history. Persist enough information to reconstruct positions and validate draws. Standardize square coordinates, UCI command format and server-generated SAN/PGN. Support all four promotion choices.

Check actual library semantics for draw claims, automatic draw, checkmate, stalemate, insufficient material, repetition and fifty/seventy-five move distinctions. Implement documented adjudication policies beyond library defaults when required by SRS. Test timeout possible-mate policy separately; do not treat a simple insufficient-material predicate as proof for every timeout position. Never trust browser-provided result or rating. Board orientation, keyboard movement, click/tap, drag, accessible square labels and promotion dialog require independent tests.

## 7. Stockfish and WebAssembly

Select an auditable browser Stockfish distribution from a trusted upstream. Host matched worker, JS/WASM and any required weights locally with correct MIME types. Run in a dedicated Web Worker; avoid blocking the UI. Start with a single-thread build to reduce memory and avoid mandatory SharedArrayBuffer isolation. Multi-thread support is optional and requires COOP/COEP headers, compatible assets and actual browser tests; do not enable blindly.

Use UCI handshake (`uci`, `uciok`, `isready`, `readyok`), query supported options before setting strength, send position/history, bounded `go` commands, process `bestmove`, cancel obsolete searches with `stop` and search-generation isolation. Validate every returned move. Terminate workers on exit and recover from initialization errors. Select at least three difficulty presets based on supported engine parameters; label as approximate strength until calibrated. No hosted inference, paid LLM or server-side bot farm. Never expose engine suggestions during active competitive online matches; engine analysis cannot itself guarantee fair play. Browser assets remain user-accessible, so anti-cheat must not depend on hiding the engine.

## 8. Backend and realtime

Use a single Node.js process with one HTTP server hosting Express and Socket.IO. Keep transport handlers thin. Implement services for authentication, players, invitations, matchmaking, game coordinator, clocks, persistence, ratings and moderation. Use pure functions for domain decisions and injected clock/repository interfaces. Validate environment on startup and fail closed when critical configuration is missing.

Authenticate sockets and protected HTTP requests using verified Supabase identity. Authorize every command against current game membership, role and state. Apply explicit origin allowlists, payload limits, per-account/IP rate limits and bounded queues. Do not accept client identity, board snapshots, elapsed time or result as authority. Do not put credentials in query parameters or logs.

Serialize commands per game; implement command IDs, expected version, durable deduplication, atomic persistence and authoritative snapshots. Acknowledge only committed mutations. Socket.IO reconnect is not proof of application recovery; reauthenticate, rejoin permitted rooms and request latest authoritative state. Use monotonic time for elapsed intervals and controlled durable recovery policy from SRS. Never rely on browser timers for outcomes. Avoid scaling to multiple server processes without coordinating ownership and queues. No Redis, Kafka, Kubernetes or microservice splitting for MVP.

## 9. Database and authentication

Use Supabase PostgreSQL and `@supabase/supabase-js` for authenticated client integration. Server may use narrowly scoped database operations/RPC or a compatible PostgreSQL driver, subject to a transaction spike. Multiple independent SDK HTTP requests are not a database transaction. Implement atomic game/move/command and terminal result/rating updates in SQL transactions or carefully secured RPC functions. Restrict function execution and privileges; use explicit search paths for security-definer functions where needed. Enable RLS for browser-accessible tables; test negative access. Service-role credentials are server-only and bypass RLS, so enforce service authorization separately.

Start with an authentication method supported by free quotas and actual delivery/redirect tests. Do not promise free bulk transactional email or assume built-in email limits support onboarding. OAuth is a candidate, not approved implementation. Never store plaintext passwords or raw session tokens in logs. Use migrations, constraints, indexes, unique command IDs and durable versioning. Do not use Supabase Realtime as a second authoritative game transport. Database schema details belong in DATABASE_SCHEMA.md.

## 10. Installation reference (after scaffolding)

Commands below are templates; run from repository root only after G0 selects compatible versions and manifests exist. Replace unpinned names with approved versions where practical. Generated Next/Tailwind configuration depends on chosen major versions; follow that version's official guide rather than mixing instructions.

```bash
# Web application dependencies (Next/React may already be scaffolded)
npm install -w @chessmuse/web next react react-dom
npm install -w @chessmuse/web react-chessboard socket.io-client @supabase/supabase-js lucide-react
# Add Tailwind integration and selected shadcn primitives for the chosen version.

# Server
npm install -w @chessmuse/server express socket.io @supabase/supabase-js zod
npm install -D -w @chessmuse/server typescript tsx @types/node @types/express

# Shared domain and runtime contracts
npm install -w @chessmuse/chess-domain chess.js
npm install -w @chessmuse/contracts zod

# Shared development tooling
npm install -D typescript prettier eslint vitest @playwright/test
npm install -D -w @chessmuse/web @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

Declare internal workspace dependencies in manifests using compatible workspace-resolved versions; do not fetch unrelated registry packages with matching names. Use an explicit build order or tested TypeScript project references. Keep root scripts independent of OS-specific shell syntax. Windows developers may use PowerShell or WSL; avoid mixing Node installs and node_modules across environments. Playwright browser binaries require disk space; install only needed browsers for local smoke tests. Docker is optional for local Supabase testing, not a mandatory dependency for the app. If local Docker is unavailable, use a separate approved free test database with migrations and synthetic data; never test destructive operations against production.

## 11. Environment and secret management

| Variable | Location | Purpose |
|---|---|---|
| NEXT_PUBLIC_SUPABASE_URL | Web | Public project URL |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Web | Browser-safe key (or documented legacy anon equivalent) |
| NEXT_PUBLIC_API_URL | Web | HTTPS API base |
| NEXT_PUBLIC_SOCKET_URL | Web | Realtime origin |
| SUPABASE_URL | Server | Identity/database project |
| SUPABASE_SERVICE_ROLE_KEY | Server only, if required | Privileged operations; minimize use |
| DATABASE_URL | Server only, if direct driver selected | Transactional connection |
| ALLOWED_ORIGINS | Server | Explicit CORS origins |
| PORT | Server | Host-assigned port |
| NODE_ENV | Both | Runtime mode |

Names are proposed; align with final SDK conventions and deployment guide. `.env.example` contains empty placeholders, not values. Public Next.js variables are bundled at build time; changing them may require rebuild. Never prefix secrets with NEXT_PUBLIC_. Store real credentials in local ignored files or provider secret settings. Validate required configuration, rotate leaked secrets immediately, redact logs, and separate development/test/production. Do not put privileged SDK initialization in a shared browser-importable module.

## 12. Free hosting verification and guardrails

| Candidate | Verify before committing |
|---|---|
| Cloudflare Pages or compatible runtime | Free allowance, terms, build limits, dynamic routes/static shells, asset size and WASM headers |
| Render | Free service entitlement, websocket transport, sleep/restart behavior, execution limits, outbound database access |
| Supabase | Free database/storage/auth quotas, email limits, project pausing, connection limits, RLS and backup options |
| GitHub | Repository and CI allowances, secret handling, artifact retention |
| Antigravity | Available free usage and model limits; manual coding fallback |

Provider plans and policies change; exact present quotas and eligibility are not independently verified here. At G0 consult official documentation and the actual account dashboard. Record verification date, plan name, usage limits, billing requirements and decision in PROGRESS.md. Do not enter a payment method or activate an upgrade without explicit approval. Stop onboarding or temporarily disable new matches if capacity is exhausted; never silently charge. A sleeping backend must show a truthful connecting/unavailable state, not fake opponents. Use health endpoints and bounded retries, not artificial keepalive traffic intended to circumvent provider policy. No guaranteed uptime on free tiers. If no free compatible runtime exists, retain local/private beta until a compliant option is approved.

## 13. Licensing and supply-chain policy

Open-source software can be free to use while still imposing obligations. Record package name, version, license SPDX identifier, source URL, copyright and notices in a dependency inventory. Common candidate licenses include MIT for React/Next.js/Tailwind/chess.js/Express/Socket.IO (verify installed releases), and GPLv3 for Stockfish. Verify browser port, artwork, fonts, weights and transitive packages independently. PostgreSQL uses its own permissive license; hosted service terms are separate from software licenses.

Stockfish distributed to browser users as WASM is distribution of software, not merely server-side use. Preserve notices and GPL text and provide corresponding source and build materials in a compliant manner for the exact distributed binary, including modifications and relevant build scripts. Review the integration boundary and combined-work obligations before publication; a worker alone does not establish license separation. Do not assume that linking to a random upstream version satisfies source obligations. Keep a `THIRD_PARTY_NOTICES.md` and engine distribution record. Do not copy competitor boards, logos or sound packs. Reject unknown, incompatible or paid-only assets; obtain appropriate review before release.

Use official registries, inspect install scripts, commit lockfiles, run dependency/security audits, triage findings and avoid automatic breaking fixes. Never blindly execute downloaded scripts or arbitrary AI-generated shell commands with elevated permissions. Do not commit credentials, dumps, private player data or generated node_modules.

## 14. Testing, quality and local workflow

| Tool | Scope |
|---|---|
| TypeScript strict | Compile-time contracts; no blanket any or ignored errors |
| ESLint / Prettier | Code quality and consistent formatting |
| Vitest | Domain rules, clocks, ratings, queues, input validation |
| Testing Library | UI states, keyboard controls, promotion and errors |
| Playwright | Two isolated browser contexts, login, matchmaking, reconnect, replay, mobile |
| SQL integration tests | Constraints, RLS, transaction atomicity and duplicate commands |

Use injected fake clocks, deterministic game fixtures and isolated test users. Test invalid moves, castling through check, en passant, promotion, repetition, checkmate, stale sequence, duplicate commands, clock expiry, concurrent finalization and unauthorized access. Test worker start, cancellation and memory on mobile. Verify no rated result for bot/local games. Run clean install, lint, typecheck, test and production builds before release. Measure SRS target of 20 concurrent games and p95 move acknowledgement below 500 ms on a warm server; record actual environment/results, not estimates. Do not load test hosted free services beyond allowed policies.

Local workflow: install approved runtime, clone repository, `npm ci`, configure ignored environment files, apply migrations to a test database, start web and server in separate terminals using root scripts, run smoke tests. Publish only after the free hosting and security gates pass. Provide manual local gameplay fallback when external infrastructure is unavailable.

## 15. Explicitly excluded technologies

No paid AI API, payment SDK, premium fonts, paid analytics, Redis, Kafka, Kubernetes, multi-region cluster, hosted Stockfish fleet, native mobile framework, heavyweight state-management framework or unnecessary ORM by default. No speculative dependencies for future variants, tournaments or coaching. A later change requires a documented problem, alternatives, cost/license review and owner approval where budget or scope changes.

## 16. G0 acceptance checklist and open decisions

- [ ] Confirm supported Node/npm versions, compatible framework and library releases, and one lockfile.
- [ ] Verify clean workspace install, lint, typecheck, test and production build.
- [ ] Verify static shell or free dynamic runtime with shared deep links and auth redirects.
- [ ] Verify free hosting terms, WebSocket support, sleep/reconnect behavior and cost guardrails.
- [ ] Verify Supabase identity flow and real transaction/RLS tests.
- [ ] Verify Stockfish worker on desktop and mobile, legal moves, cancellation and source/license compliance.
- [ ] Record dependency inventory, upstream notices and security findings.
- [ ] Confirm no paid account feature or payment flow activated.
- [ ] Record architecture decisions and actual evidence in PROGRESS.md.

Open decisions: exact package versions, final route/runtime choice, authentication method and email delivery, database transaction adapter, selected Stockfish distribution and artwork, free plan limits, browser support and clock/rating policies. Resolve progressively, not by claiming untested integrations are complete.

## 17. Antigravity implementation instructions

Read all governing documents. Begin with G0 and a minimal vertical slice, not all features at once. Explain dependency additions and changes to architecture before implementation. Use official documentation for the selected versions. Preserve zero-budget and free-to-play constraints. Never simulate successful network operations or present bots as humans. Keep server authority and transaction guarantees intact. Run relevant checks and report failures, blockers and exact evidence. Update PROGRESS.md and dependency inventory after each gate. Do not deploy, expose secrets, enable billing or expand MVP scope merely to make a demo appear complete.

## 18. Official reference starting points

Use these upstream documentation entry points during G0; their current contents and plan limits are not asserted as verified by this document.

- https://nodejs.org/ — runtime support
- https://docs.npmjs.com/ — workspaces and lockfiles
- https://nextjs.org/docs — framework and static exports
- https://tailwindcss.com/docs — version-specific styling setup
- https://ui.shadcn.com/docs — component setup
- https://github.com/Clariity/react-chessboard — board library
- https://github.com/jhlywa/chess.js — rule library
- https://stockfishchess.org/ and https://github.com/official-stockfish/Stockfish — engine and licensing
- https://socket.io/docs/v4/ — realtime transport
- https://supabase.com/docs — authentication, PostgreSQL, RLS
- https://developers.cloudflare.com/pages/ — frontend hosting
- https://render.com/docs — server hosting
- https://playwright.dev/ and https://vitest.dev/ — testing

**End of document. Next: DATABASE_SCHEMA.md.**

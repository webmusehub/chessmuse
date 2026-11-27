# ChessMuse — Zero-Budget Development Strategy

| Field | Value |
|---|---|
| Document | ZERO_BUDGET.md |
| Version | 1.0 |
| Status | Proposed implementation policy |
| Product stage | Idea / pre-MVP |
| Incremental development budget | ₹0 |
| Initial monthly hosting budget | ₹0 |
| Owner | Project founder |

## 1. Purpose and governing constraints

ChessMuse is a free-to-play chess platform developed using existing hardware, internet connectivity, open-source software and compliant free service allowances. Zero budget means zero additional monetary expenditure, not zero effort, electricity, bandwidth or opportunity cost. No unlimited availability or permanent free hosting is promised.

Read PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md, SRS.md, ARCHITECTURE.md, TECH_STACK.md, DATABASE_SCHEMA.md and GAME_STATE.md before implementation. MVP_SCOPE.md governs release scope. GAME_STATE.md governs match integrity. Cost controls must never silently weaken security or correctness. Where documents conflict, record the conflict and seek a decision before affected implementation.

- All player-facing functionality is free. Do not implement subscriptions, payment gateways, wallets, entry-fee wagering or cash payouts.
- No paid cloud resources, paid AI API, paid domain, premium assets, paid monitoring, automatic upgrades or trial that automatically converts to a paid plan.
- No new purchase, payment method or paid contract without explicit owner approval. Prefer services with hard free limits and no payment method requirement.
- Do not evade quotas with multiple accounts, synthetic keepalive traffic, or repeated trial registrations.
- Do not treat sponsor-funded rewards as secured; tournaments are later-release work and prizes require confirmed funding and appropriate review.
- Every dependency must have a verified compatible license. Free download does not imply unrestricted commercial use.

## 2. Cost register and architecture

| Resource | Preferred candidate | Budget | Fallback |
|---|---|---:|---|
| Web hosting | Cloudflare Pages static export or compatible free runtime | ₹0 | Local Next.js server |
| Real-time backend | Render free service | ₹0 | Local Node.js server / private LAN testing |
| Database | Supabase free PostgreSQL | ₹0 | Local PostgreSQL or local Supabase for development |
| Auth | Supabase Auth | ₹0 | Local auth testing through local Supabase |
| Chess engine | Chess.js | ₹0 | Retain tested compatible dependency |
| Bot engine | Stockfish WASM in browser worker | ₹0 | Lower resource preset or disable bots with clear explanation |
| Matchmaking | Single-process bounded in-memory queues | ₹0 | Pause matchmaking at capacity |
| Code and CI | GitHub and local testing | ₹0 | Local Git and local test execution |
| Fonts/icons/UI | System fonts, Lucide, shadcn/ui | ₹0 | System fonts and original UI |
| Monitoring | Provider dashboards and bounded application logs | ₹0 | Local diagnostics |
| Domain/TLS | Provider subdomain and managed TLS | ₹0 | Local development only |
| AI coding | Antigravity within available free entitlement | ₹0 | Manual coding and documentation |

Total authorized incremental spending: ₹0. The above are architectural candidates, not evidence of provisioned accounts or guaranteed present entitlements. Keep a single game server; no Redis, Kubernetes, distributed queues, paid CDN or hosted engine fleet in MVP.

## 3. Provider verification gate (G0)

Before account provisioning or deployment, consult current official documentation and actual account dashboards. Record date, source URL, plan, exact quota and unit, reset window, commercial-use eligibility, regional availability, card requirement, overage behavior, hard cap, notification options and fallback in PROGRESS.md. Never invent quota numbers or assume free status from old tutorials.

| Provider | Verification checklist | Official starting point |
|---|---|---|
| Cloudflare | Build limits, asset size, requests, runtime eligibility, route compatibility, WASM MIME and isolation headers | https://developers.cloudflare.com/pages/ |
| Render | Free instance entitlement, websocket support, sleep/restart, outbound traffic, memory, hours, bandwidth, overage behavior | https://render.com/docs |
| Supabase | Database size, egress, auth MAU, email quotas, storage, connections, project pausing, backup/export options | https://supabase.com/pricing |
| GitHub | Repository visibility, Actions allowance, artifact retention and spending controls | https://docs.github.com/en/billing |
| Antigravity | Available plan, model allowance, reset behavior and billing settings | https://antigravity.google/ |
| Stockfish | GPL obligations, source correspondence, redistribution and WASM package licenses | https://stockfishchess.org/ |

If plan eligibility or billing safety cannot be demonstrated, do not activate that service. Continue with local development. Do not turn a free trial into a production dependency. Capture screenshots or links to the evidence without exposing account credentials.

## 4. Local-first development

Use existing Windows development environment, Node.js supported LTS, npm workspaces and Git. Verify installed versions and compatibility against TECH_STACK.md. Do not require paid IDE extensions. Use local web and server processes, a test database and isolated browser sessions. Local Supabase may require Docker; if Docker resources are unsuitable, use local PostgreSQL for persistence tests and a verified free Supabase project for auth integration. Local PostgreSQL alone does not provide Supabase Auth.

Run unit, integration and end-to-end tests locally first. Prefer minimal fixture datasets, deterministic clocks and two browser contexts. Run `npm ci` from committed lockfiles. Keep secrets in ignored environment files and placeholders in `.env.example`. Never commit database credentials, service-role keys or access tokens. Document reproducible commands in README.md after scripts are implemented.

Offline 1v1 means same-device play without a live game server after necessary assets are loaded. Do not promise installable offline/PWA operation without separate implementation and tests.

## 5. Frontend and asset optimization

- Use code splitting and lazy-load bot assets only when entering bot mode. Do not download Stockfish on every dashboard visit.
- Cache versioned static assets with suitable headers; do not publicly cache authenticated responses or private games.
- Use original or license-compatible chess piece artwork, optimized SVG where safe, compressed raster assets and system fonts.
- Paginate history and leaderboards; start with 20 entries per page as a proposed UI default. Avoid continuous polling and unbounded lists.
- Validate dynamic routes `/game/[id]`, `/games/[id]`, `/profile/[handle]` and `/invite/[token]`. Arbitrary IDs are not generally compatible with a pure Next.js static export without a deliberate routing approach. Verify a compatible free runtime or explicitly revise routes to static shells with validated query parameters and update the frontend contract. Do not silently break deep links.
- Verify auth redirects, TLS, websocket origins, cache rules and WASM headers in production-like tests.

## 6. Real-time backend efficiency

Maintain a single authoritative Node.js process with bounded in-memory matchmaking. No persistent queue writes for every search tick. One authenticated socket per active application session, scoped game rooms, validated payloads, bounded retries and cleanup on logout, disconnect and route exit.

Use server-side monotonic clocks, durable move transactions and versioned snapshots as specified in GAME_STATE.md. Send confirmed moves and clock anchors rather than writing countdown ticks to the database. Client interpolates the display; server remains authoritative. Persist every accepted online move and required rating/result transaction. Cost reduction must not remove atomicity or idempotency.

Proposed initial capacity test: 20 concurrent matches / 40 players; warm-server move acknowledgement p95 below 500 ms. This is a target, not measured capacity. Set admission caps from actual memory, CPU, database and latency measurements, with headroom. Start with Rapid matchmaking during scheduled pilot sessions to reduce empty queues. Never present bots as humans.

Cold starts: show a truthful connecting state, use bounded connection attempts, allow cancellation and offer local/bot mode. Never send artificial traffic to bypass provider sleep. Process restart follows GAME_STATE.md: abort affected active matches safely without rating loss, release seats, preserve completed games. Do not invent a winner when persistence or clock integrity is uncertain.

## 7. Database and authentication efficiency

Use DATABASE_SCHEMA.md and tested migrations. Maintain indexes on common access paths; query only needed columns. Avoid unbounded selects, repeated full-history downloads, public access to privileged tables and redundant copies of PGN/state. Keep game commands deduplicated under a reviewed retention policy; never delete records while valid retry windows or integrity obligations remain.

Use small connection pools within verified provider limits. Track database size, egress, connection usage, auth MAU, email delivery and storage. Do not store images, video or large engine binaries in PostgreSQL. Do not write clock ticks or high-frequency presence events to durable tables.

Test email verification and recovery limits before inviting players. OAuth may reduce email dependence but must be independently verified and configured correctly. Never disable authentication protections simply to avoid delivery quotas. Do not create artificial identities to avoid limits. Restrict new registration if safe onboarding cannot be maintained.

Use bounded retention for transient logs, rejected commands and debug events, subject to privacy/security needs and approved policies. Do not purge match history, sanctions or user data arbitrarily. Provide a controlled export/restore plan; encrypt backups, restrict access and test restoration on a separate test database. Do not assume a provider-managed backup is included in a free plan.

## 8. Free AI and bot engine

Run Stockfish via browser Web Worker and WASM. Use bounded search time/depth, one worker per active bot session, cancellation on exit and stale-response generation IDs. Prefer a verified single-thread build where cross-origin isolation is unavailable. Offer lightweight difficulty presets for slower devices. Validate every returned move using chess rules.

Do not use a hosted LLM or hosted engine service. Future analysis may run locally after a match, with evaluation-derived classifications and rule-based explanations. Do not claim a rule-based explanation is a generative AI tutor. Do not enable analysis assistance during competitive gameplay. Puzzles, coaching and advanced analysis are outside MVP scope.

Record exact Stockfish distribution, version, source URL, license, notices and corresponding-source obligations. Confirm compliance before distributing WASM. Track licenses for neural network files and bundled dependencies as applicable. Do not assume all artwork in a public repository is reusable.

## 9. Usage measurement and cost forecasting

Use a simple local spreadsheet or Markdown register, not paid analytics. Actual provider metering is authoritative. For each metric, record quota, measured use, percent, reset date, projected usage, verification date and owner action. Missing metrics are unknown, not zero.

Illustrative engineering model (not provider quota or observed usage):

| Variable | Pilot assumption |
|---|---:|
| Completed online games/month | 1,000 |
| Accepted half-moves/game | 60 |
| Combined logical persisted bytes/half-move | 1,000 |
| Estimated logical move data/month | 60 MB |
| Online game duration average | 10 minutes |
| Game-server concurrent match target | 20 |

Actual storage includes indexes, metadata, commands, games, ratings, reports and database overhead; physical writes and egress differ from this estimate. Measure with real tests before capacity decisions. Estimate monthly engine asset transfer as compressed asset bytes multiplied by uncached downloads, then compare against provider meters. Estimate game network traffic from observed bytes per session, including reconnects and protocol overhead. Do not convert illustrative usage into a promise of a supported player count.

## 10. Quota thresholds and admission controls

The following percentages are proposed internal thresholds of each verified free quota, not provider limits. Apply per metric, and act sooner if projected exhaustion or operational risk warrants it.

| Usage | Action |
|---|---|
| Below 60% | Normal pilot operations; monitor trend |
| 60–79% | Investigate growth; reduce optional traffic and logging |
| 80–89% | Restrict new registration or new online matches where relevant; maintain active-game completion headroom |
| 90% or projected exhaustion before reset | Pause affected new workloads; preserve existing data and finish active games when safe |
| Hard limit / outage | Fail closed for affected competitive operations; show clear status and safe alternatives |

Never depend solely on a warning email. If the provider supports a genuine hard spending cap, set it to zero and verify its behavior; otherwise use only a plan with safe documented overage behavior or decline deployment. Quota dashboards may lag. Reserve sufficient headroom for existing matches and safety operations. Admin bypasses must not bypass admission or budget controls. Maintain local runbook commands for pause/resume and document authorization.

## 11. Reliability, security and fallback runbook

| Incident | Required action |
|---|---|
| Backend asleep or unreachable | Show connection status, bounded retry, optional local/bot mode |
| Database unavailable | Stop new online games and unsafe mutations; recover or abort per GAME_STATE.md |
| CPU/memory pressure | Limit new sessions; investigate before increasing capacity |
| Authentication quota exhausted | Pause new onboarding, preserve security and communicate |
| Engine asset failure | Offer retry or local human mode; no fake result |
| Free plan removed/changed | Pause affected deployment; evaluate compatible free options or local pilot |
| Unexpected billing warning | Stop affected resource expansion, inspect usage, notify owner; do not authorize charges |
| Suspected credential exposure | Revoke/rotate credentials, investigate access and document incident |

Do not deploy publicly from a personal machine unless security and network exposure have been separately assessed. Local/LAN testing is the default fallback. If no compliant free public hosting exists, public deployment is blocked, not silently converted to paid hosting. Preserve user data and verified outcomes when switching providers. Never represent a planned fallback as already operational.

## 12. Deployment and cost acceptance tests

| ID | Scenario | Pass condition |
|---|---|---|
| ZB-01 | Review billing settings | No paid plan, automatic paid conversion or unauthorized payment method |
| ZB-02 | Provider verification | Current official sources and dashboard evidence recorded |
| ZB-03 | Dependency audit | Licenses and versions documented; no paid runtime requirement |
| ZB-04 | Local build | Web and server build/test without paid services |
| ZB-05 | Route deep links | All MVP links and auth redirects function on chosen free runtime |
| ZB-06 | Bot loading | Engine initializes only when required; no paid inference requests |
| ZB-07 | Multiplayer capacity | Test 20 concurrent games and record measured limits/latency |
| ZB-08 | Clock efficiency | No database write per display tick |
| ZB-09 | Quota simulation | New work restricted at configured thresholds |
| ZB-10 | Cold start | Truthful status, cancellation and bounded retries |
| ZB-11 | Server restart | Affected matches aborted without rating loss |
| ZB-12 | Database outage | Fail closed; no invented results or duplicate ratings |
| ZB-13 | Authentication throttling | No insecure bypass when delivery is limited |
| ZB-14 | Backup recovery | Test export and restoration without paid tooling |
| ZB-15 | Billing audit | Actual incremental cost ₹0 at pilot launch and after review window |
| ZB-16 | Free plan loss | Local fallback tested; no automatic paid migration |

These are planned acceptance tests, not completed results. Record commands, dates and actual observations in PROGRESS.md. Do not announce production readiness until required security, gameplay and cost tests pass.

## 13. Cost register template and review cadence

Maintain a table in PROGRESS.md or a separate tracked cost register:

| Service / metric | Verified free allowance | Actual usage | Reset date | Projected usage | Evidence date/link | Action |
|---|---|---|---|---|---|---|
| Frontend builds/transfer | Pending | Unknown | Pending | Unknown | Pending | Verify |
| Server runtime/transfer | Pending | Unknown | Pending | Unknown | Pending | Verify |
| Database size/egress | Pending | Unknown | Pending | Unknown | Pending | Verify |
| Auth users/email | Pending | Unknown | Pending | Unknown | Pending | Verify |
| CI minutes/artifacts | Pending | Unknown | Pending | Unknown | Pending | Verify |

Review before each deployment, daily during initial public pilot and weekly during stable beta. Recheck immediately after traffic spikes or plan changes. Record any spending exposure, not only invoices. Do not publish account identifiers or credentials in the register.

## 14. Scaling policy and Antigravity instructions

Improve efficiency before adding infrastructure. Use scheduling, limited queues, browser compute, efficient storage and measured admission caps. If demand exceeds safe free capacity, create a waitlist or pause onboarding. Do not compromise fair play, privacy or accessibility. Paid infrastructure is not authorized by this document; any future budget change requires explicit owner approval and revised documentation.

Antigravity must read all governing documents, inventory dependencies, document provider verification, maintain a strict zero-spend posture, test locally, implement cost controls, record actual evidence and disclose blockers. Never activate paid services, invent free quotas, hide failed tests, install speculative infrastructure or claim an unverified deployment is operational. No real-money gaming or payments in the current scope.

Open decisions: exact provider plans/quotas, compatible frontend routing/runtime, auth method and email limits, backup retention, resource thresholds derived from load testing, final software versions and licenses. The ₹0 goal assumes existing device and connectivity. No cloud accounts have been created, billing settings inspected or deployments executed by this document. All proposed thresholds and capacity assumptions require verification.

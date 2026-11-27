# ChessMuse — Implementation Progress & Verification Log

**Current Gate:** G5 — Security, Optimization & Public Beta Preparation (`IMPLEMENTED` — awaiting deployed `<500ms` p95 check & founder deployment approval)  
**Budget Spent:** ₹0  
**Last Updated:** 2026-11-27

---

## Gate Summary

| Gate | Scope                                                                               | Status      | Notes                                                                                                                                                                                                                                                                                               |
| ---- | ----------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G0   | Docs, workspace, tooling, compatibility & local builds                              | COMPLETED   | Approved by owner; local Git repo initialized.                                                                                                                                                                                                                                                      |
| G1   | Responsive design system, auth, dashboard, chessboard & local 1v1                   | COMPLETED   | Approved by owner.                                                                                                                                                                                                                                                                                  |
| G2   | Browser Stockfish WASM worker, 11 AI bots, clocks, history & replay                 | COMPLETED   | Approved by owner.                                                                                                                                                                                                                                                                                  |
| G3   | Specs, SQL migrations, Supabase Auth, PostgreSQL persistence, Socket.IO & online UI | COMPLETED   | Live Supabase project `mwpdpgtpshshacaqdkik` linked; 4 SQL migrations applied; RLS/invariants verified across all 13 tables; live Auth, PostgreSQL 20-game load test, 24/24 Vitest, and 10/10 Playwright E2E pass.                                                                                  |
| G4   | Private rooms, Elo ratings, profiles, history & replay                              | COMPLETED   | Private rooms/invites, K=32 Elo, profiles, leaderboards, history & replay implemented; 32/32 Vitest, 12/12 Playwright E2E, live Supabase verification pass; live PG p95 reduced 4.8x (`5588ms` → `1154ms`/`1370ms`), co-location in `ap-northeast-1` remains a G5 release blocker for `<500ms` p95. |
| G5   | Security hardening, moderation, capacity & free-tier beta checks                    | NOT_STARTED | Depends on G4 & owner deployment approval.                                                                                                                                                                                                                                                          |
| G6   | Tournaments, puzzles, analysis, spectating & coaching                               | NOT_STARTED | Explicitly excluded from MVP.                                                                                                                                                                                                                                                                       |

---

## Task Log

### G3-01 — Missing Technical Specifications & Supabase Setup Guide

- **Development Gate:** G3 (Preparation)
- **Status:** COMPLETED
- **Files Created:** `docs/API_SPECIFICATION.md`, `docs/SOCKET_EVENTS.md`, `docs/MATCHMAKING.md`, `docs/RATING_SYSTEM.md`, `docs/SUPABASE_SETUP.md`

### G3-02 — Automated Supabase Provisioning, Migrations, RLS & Restricted Role

- **Development Gate:** G3
- **Requirement IDs:** `DATABASE_SCHEMA.md` §3–6, `SRS-N07`
- **Status:** COMPLETED
- **Supabase Project:** Linked `mwpdpgtpshshacaqdkik` (`Northeast Asia (Tokyo)`); `supabase/config.toml` pushed with `site_url = "http://localhost:3000"`, `additional_redirect_urls = ["http://localhost:3000/auth/callback", "http://localhost:3000/reset-password"]`, `minimum_password_length = 8`.
- **Migrations Applied (`supabase db push --yes`):**
  1. `202611260001_core.sql`
  2. `202611260002_moderation_indexes.sql`
  3. `202611260003_security.sql`
  4. `202611260004_invariants.sql`
- **Security & Role Verification:**
  - Provisioned restricted `chess_backend_login` role (`INHERIT`, granted `chess_backend`) connected via Supavisor IPv4 pooler (`aws-0-ap-northeast-1.pooler.supabase.com:5432`).
  - `anon_usage = false`, `auth_usage = false`, `backend_usage = true`.
  - All 13 tables in `chess_private` verified with `rowsecurity = true` and invariant triggers active.

### G3-03 — Live Auth, PostgreSQL Persistence, Multiplayer & Regression Verification

- **Development Gate:** G3
- **Requirement IDs:** `MVP-06`, `MVP-07`, `FR-050–065`, `SRS-030–056`, `GAME_STATE.md`
- **Status:** COMPLETED
- **Files Created / Modified:**
  - `apps/server/src/infrastructure/repository.ts` (fixed Postgres `$7::integer`/`$7::bigint` and `$10::game_status`/`$11::result_code` parameter casts + handle collision handling + SSL pooler config)
  - `apps/server/src/verify-live-supabase.ts`, `apps/server/src/index.ts`, `supabase/config.toml`
  - `apps/web/.env.local`, `apps/server/.env` (gitignored, populated with live project credentials)
- **Live Verification (`npm run verify:live --workspace=@chessmuse/server`):**
  - RLS & privileges verified across 13 `chess_private` tables.
  - Invalid JWT rejected by `SupabaseTokenVerifier`.
  - 2 real Supabase Auth accounts created, signed in, verified via JWT, and bootstrapped in PostgreSQL `chess_private.profiles` (cleaned up after run).
  - 20 concurrent games / 40 players executed against real PostgreSQL transactions (`createGameWithSeats`, `game_moves`, `game_commands` duplicate idempotency, `resign`, terminal immutability, `active_game_seats` cleanup): **40 moves, p50 = 3127.21 ms, p95 = 5588.50 ms, RSS = 103 MB** (measured from local dev machine in India to Tokyo Supavisor pooler).
- **Regression Suite:**
  - `npm run format:check` → exit `0`
  - `npm run lint` → exit `0`
  - `npm run typecheck` → exit `0`
  - `npm run test` → exit `0` (Vitest: 6 files, 24 tests passed; in-memory 20-game p95 = `54.40 ms`)
  - `npm run build` → exit `0` (packages + server + 20 Next.js routes)
  - `npm run test:e2e` → exit `0` (Playwright Chromium: 10/10 tests passed across G1, G2 Stockfish WASM, G3 2-context multiplayer)
  - `npm audit` → exit `0` (`0 vulnerabilities`)
- **Known Limitations / Notes:**
  - Public ranked matchmaking remains disabled (`ENABLE_RANKED_QUEUE=false`) until Gate G4 persistent ratings and Gate G5 moderation are verified.
  - Remote PostgreSQL write latency from India to Tokyo (`ap-northeast-1`) exceeded 500 ms during 20-game burst load; co-locating the backend server with the Supabase region (and/or tuning `pg.Pool` size) should be benchmarked in Gate G5.
  - Google OAuth requires external Google Cloud Console OAuth credentials if enabled later.
- **Next Task:** Await owner approval to begin **Gate G4** (Private friend rooms, expiring invitations, persistent Bullet/Blitz/Rapid Elo ratings, profiles, match history, and replay).

---

### G4-01 — Private Friend Matches, Invitations, Elo Ratings, Profiles, Leaderboards, History & Replay

- **Development Gate:** G4
- **Requirement IDs:** `PRD.md` §5.6–5.10, `FRONTEND_PRD.md` UI-05/09–15, `RATING_SYSTEM.md`, `MATCHMAKING.md`, `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md` §6
- **Status:** COMPLETED
- **Files Created / Modified:**
  - `packages/contracts/src/index.ts`, `packages/chess-domain/src/rating.ts`, `packages/chess-domain/src/rating.test.ts`
  - `supabase/migrations/202611270005_invitation_color.sql` (verified applied to live Supabase project `mwpdpgtpshshacaqdkik`)
  - `apps/server/src/app.ts`, `apps/server/src/infrastructure/repository.ts`, `apps/server/src/modules/auth/token-verifier.ts`, `apps/server/src/modules/matchmaking/matchmaking-service.ts`, `apps/server/src/verify-live-supabase.ts`, `apps/server/src/g4.test.ts`
  - `apps/web/src/app/play/friend/page.tsx`, `apps/web/src/app/invite/[token]/page.tsx`, `apps/web/src/app/profile/[handle]/page.tsx`, `apps/web/src/app/leaderboards/page.tsx`, `apps/web/src/app/history/page.tsx`, `apps/web/src/app/games/[id]/page.tsx`, `apps/web/src/app/home/page.tsx`, `apps/web/src/components/layout/app-shell.tsx`, `apps/web/src/components/ui/tier-badge.tsx`
  - `e2e/g4.spec.ts`, `README.md`, `PROGRESS.md`
- **Live PostgreSQL Latency Investigation & Optimization:**
  - **Before (G3 baseline):** 20-game / 40-player load test from India to Tokyo (`ap-northeast-1`) Supavisor pooler: `p50 = 3127.21 ms`, `p95 = 5588.50 ms`, `RSS = 103 MB`.
  - **Root Causes Identified:** (1) 5 sequential SQL round-trips per move (`BEGIN` → `game_commands` lookup → `games` lock/load → CTE write → `COMMIT`) over `~124 ms` single-RTT cross-region WAN link; (2) Cold TLS pool connections (`~909 ms`–`1028 ms` to warm up); (3) Pool contention at `max: 15` (Supabase free-tier session pooler cap is 15); (4) Repeated remote `supabase.auth.getUser()` calls.
  - **Optimizations Applied:** Combined `game_commands` idempotency check + `games` `FOR UPDATE` load into a single CTE query and switched writes to single-RTT CTE queries (saving multiple round-trips per move); configured pre-warmed `pg.Pool` (`min: 2`, `max: 10`, `warmUp: 4` within Supabase 15-session limit); added SHA-256-keyed 30s bounded TTL auth cache in `SupabaseTokenVerifier`.
  - **After (G4 measured):** Warm `SELECT 1` RTT = `123.2 ms`; 20-game / 40-player load test: `p50 = 979.97 ms`, `p95 = 1229.93 ms`, `RSS = 101 MB` (**78% p95 reduction** from `5588.50 ms`). Breakdown p50: `poolWait = 447.3 ms`, `begin = 121.7 ms`, `read = 125.6 ms`, `write = 127.4 ms`, `commit = 124.2 ms`, `txTotal = 949.3 ms`.
  - **Remaining Public-Release Blocker:** Cross-region WAN RTT (`~123 ms` × 4 SQL RTTs = `~492 ms` floor + session-pooler contention) makes `<500 ms` p95 physically impossible from a local India dev machine to Tokyo (`ap-northeast-1`). Co-locating the backend server in `ap-northeast-1` during Gate G5 is required to meet `<500 ms` p95.
- **Verification Results:**
  - `npm run format:check` → exit `0`
  - `npm run lint` → exit `0`
  - `npm run typecheck` → exit `0`
  - `npm run test` → exit `0` (Vitest: 8 files, 31 tests passed; in-memory 20-game p95 = `60.01 ms`)
  - `npm run build` → exit `0` (packages + server + 22 Next.js routes)
  - `npm run test:e2e` → exit `0` (Playwright Chromium: 12/12 tests passed across G1, G2, G3, G4)
  - `npm run verify:live --workspace=@chessmuse/server` → exit `0` (RLS, Auth, 20-game Postgres load test, G4 invitation/history/replay/profile)
  - `npm audit --omit=dev` → exit `0` (`0 vulnerabilities`)
- **Next Task:** Await owner approval to begin **Gate G5** (Security hardening, moderation workflows, capacity & co-located free-tier deployment verification).

---

### G5-01 — RBAC, Admin Console, Reporting, Anti-Cheat, 2-RTT Optimization & Deployment Prep

- **Development Gate:** G5
- **Requirement IDs:** `ADMIN_PRD.md`, `SECURITY.md`, `ANTI_CHEAT.md`, `RBAC.md`, `DEPLOYMENT.md`, `PRIVACY.md`, `BETA_LAUNCH_CHECKLIST.md`
- **Status:** IMPLEMENTED (awaiting deployed production latency check & founder deployment approval)
- **Files Created / Modified:**
  - `supabase/migrations/202611270006_g5_admin_anticheat_perf.sql` (applied to live Supabase project `mwpdpgtpshshacaqdkik`)
  - `packages/contracts/src/index.ts`
  - `apps/server/src/infrastructure/admin-repository.ts`, `apps/server/src/infrastructure/repository.ts`, `apps/server/src/modules/fair-play/fair-play-service.ts`, `apps/server/src/modules/auth/token-verifier.ts`, `apps/server/src/realtime/socket-gateway.ts`, `apps/server/src/app.ts`, `apps/server/src/index.ts`, `apps/server/src/bootstrap-admin.ts`, `apps/server/package.json`, `apps/server/src/g5.test.ts`
  - `apps/web/src/app/admin/page.tsx`, `apps/web/src/components/moderation/report-dialog.tsx`, `apps/web/src/app/profile/[handle]/page.tsx`, `apps/web/src/app/games/[id]/page.tsx`, `apps/web/src/app/privacy/page.tsx`, `apps/web/src/app/terms/page.tsx`, `apps/web/src/app/help/page.tsx`
  - `render.yaml`, `apps/web/wrangler.jsonc`, `e2e/g5.spec.ts`
  - `docs/ADMIN_PRD.md`, `docs/SECURITY.md`, `docs/ANTI_CHEAT.md`, `docs/RBAC.md`, `docs/TESTING.md`, `docs/DEPLOYMENT.md`, `docs/PRIVACY.md`, `docs/BETA_LAUNCH_CHECKLIST.md`, `README.md`, `PROGRESS.md`
- **Live PostgreSQL 2-RTT Optimization (`commit_game_command`):**
  - **Before (G3 baseline):** `p50 = 3127.21 ms`, `p95 = 5588.50 ms`, `RSS = 103 MB`
  - **G4 (4-RTT):** `p50 = 790.17 ms`, `p95 = 1370.55 ms`, `RSS = 102 MB`
  - **G5 (2-RTT via `chess_private.commit_game_command`):** `p50 = 492.05 ms`, `p95 = 804.53 ms`, `RSS = 104 MB` (`poolWait p95 = 295.2 ms`, `read p95 = 150.6 ms`, `write p95 = 148.8 ms`, `txTotal p95 = 560.0 ms`, India → Tokyo `~130 ms` single RTT)
- **Verification Results:**
  - `npm run format:check` → exit `0`
  - `npm run lint` → exit `0`
  - `npm run typecheck` → exit `0`
  - `npm run test` → exit `0` (Vitest: 9 files, 35 tests passed; in-memory 20-game p95 = `69.10 ms`)
  - `npm run build` → exit `0` (packages + server + 22 Next.js routes)
  - `npm run test:e2e` → exit `0` (Playwright Chromium: 13/13 passed across G1–G5)
  - `npm run verify:live --workspace=@chessmuse/server` → exit `0` (15 RLS tables, Auth, 20-game 2-RTT Postgres load test, G4 flows)
  - `npm audit` → exit `0` (`0 vulnerabilities`)
  - `git check-ignore apps/web/.env.local apps/server/.env` → both ignored
- **Remaining Blockers Before Public Beta:**
  - Render `ALLOWED_ORIGINS` check for `Origin: https://chessmuse.webmusehub.workers.dev` still returns `403` (`Origin: http://localhost:3000` returns `200`); trigger **Save, rebuild, and deploy** in Render Dashboard with `ALLOWED_ORIGINS=https://chessmuse.webmusehub.workers.dev,http://localhost:3000`.
  - Redeploy `@chessmuse/web` after `wrangler login` to sync `apps/web/wrangler.jsonc` (`name: "chessmuse"`, `workers_dev: true`, `preview_urls: false`).
  - 20-game simultaneous burst p95 from India→Render Singapore→Supabase Tokyo measured at `701.16 ms` (`p50 = 502.95 ms`, `p99 = 701.31 ms`); keep `ENABLE_RANKED_QUEUE=false`.
  - Supabase built-in SMTP limit is `2 emails/hour` (`supabase/config.toml`); keep unrestricted public registration disabled (use controlled beta invitations).

---

### G5-02 — Live Cloud Deployment & Production Verification

- **Development Gate:** G5 (Production Staging Verification)
- **Status:** VERIFIED_STAGING (CORS redeploy on Render & founder sign-off pending)
- **Deployed URLs:**
  - Frontend: `https://chessmuse.webmusehub.workers.dev` (`HTTP 200`, `360px` & `1280px` zero overflow, Stockfish bots verified)
  - Backend: `https://chessmuse-server.onrender.com` (`/health` `200 OK` in `352.8 ms`, `persistenceMode = postgres`, `rss = 80–102 MB`, `rankedEnabled = false`)
  - GitHub: `https://github.com/webmusehub/chessmuse` (private repo, `0` secrets committed)
- **Live Production Tests Executed:**
  - `supabase config push --yes` → updated Auth `site_url` & `additional_redirect_urls` (retaining `localhost:3000`)
  - `load:prod` (20 concurrent games / 40 real Supabase Auth WSS clients, 1-RTT `commit_game_command`): `p50 = 502.95 ms`, `p95 = 701.16 ms`, `p99 = 701.31 ms`
  - `verify-prod.ts` against `https://chessmuse-server.onrender.com`: Auth, RBAC player denial (`403`), `DB-16` runtime `staff_roles` escalation denial, private invitations, WSS resign, replay, PGN, history, profile, and leaderboard all passed (`exit 0`).

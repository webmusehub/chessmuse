# ChessMuse — Testing & Verification Guide

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |

## 1. Test Suites
- **Unit & Integration (`npm run test` — Vitest):**
  - `@chessmuse/chess-domain`: standard chess rules, draws, stalemate, Elo K=32, floor 100, ranking tiers.
  - `@chessmuse/contracts`: Zod payload validation.
  - `@chessmuse/web`: Stockfish UCI/controller cancellation and bot presets.
  - `@chessmuse/server`: `/health` safety (`app.test.ts`), 20-game concurrent Socket.IO load test (`multiplayer.test.ts`), G4 private rooms/Elo/profiles/leaderboards/history/replay (`g4.test.ts`), G5 RBAC/admin/reporting/sanctions/fair-play/socket-disconnect (`g5.test.ts`).
- **End-to-End (`npm run test:e2e` — Playwright):**
  - Chromium across 360px mobile and 1280px desktop viewports (`smoke.spec.ts`, `bot.spec.ts`, `multiplayer.spec.ts`, `g4.spec.ts`, `g5.spec.ts`).
- **Live Supabase & PostgreSQL (`npm run verify:live --workspace=@chessmuse/server`):**
  - Verifies RLS across all 15 `chess_private` tables, real Supabase Auth JWTs, 20-game / 40-player PostgreSQL transaction load test (2-RTT `commit_game_command`), and G4 invitation/history/replay/profile queries.

## 2. Standard Verification Commands
```sh
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e
npm run verify:live --workspace=@chessmuse/server
npm audit
```

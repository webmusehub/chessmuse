# ChessMuse

**Status:** Pre-MVP (Gates G0–G4 Completed; Gate G5 Implemented, Awaiting Deployment Approval)  
**Pricing:** 100% Free-to-Play (₹0 incremental development & hosting budget)

ChessMuse is an open-source-oriented, competitive standard-chess web platform inspired by Chess.com and Lichess with original branding and a zero-budget engineering approach.

> **Honest Status Notice:** Local 1v1 (`/play/local`), Browser Stockfish AI (`/play/bot`), real-time casual multiplayer (`/play/online`, `/game/[id]`), private friend rooms (`/play/friend`, `/invite/[token]`), Elo ratings (K=32, floor 100, Bronze–Legend tiers), player profiles (`/profile/[handle]`), leaderboards (`/leaderboards`), match history (`/history`), game replay (`/games/[id]`), player reporting, basic fair-play indicators, and `/admin` RBAC moderation console are implemented. Public ranked matchmaking (`ENABLE_RANKED_QUEUE=false`) and public deployment remain disabled pending deployed Singapore→Tokyo latency verification and founder approval.

## Repository Layout

```text
ChessMuse/
├── apps/
│   ├── web/               # Next.js 16 + React 19 + Tailwind CSS v4 + Stockfish 19 WASM
│   └── server/            # Express 5 + Socket.IO authoritative game server
├── packages/
│   ├── contracts/         # Shared Zod schemas, time controls, and socket/API contracts
│   └── chess-domain/      # Pure standard-chess rules adapter (chess.js)
├── supabase/
│   ├── migrations/        # Reviewed SQL migrations (0001-0005)
│   └── tests/             # Policy and invariant SQL verification queries
├── docs/                  # Product, design, architecture, API, socket, DB & setup specs
├── AGENTS.md              # Root pointer to docs/AGENTS.md
├── PROGRESS.md            # Gate-by-gate implementation & verification log
├── THIRD_PARTY_NOTICES.md # Dependency license inventory and Stockfish GPL-3.0 notices
└── .env.example           # Safe environment variable template
```

## Prerequisites

- **Node.js:** `>=22.12.0` (verified locally on `v22.16.0`; see `.nvmrc`)
- **npm:** `>=10.0.0` (verified locally on `10.9.2`)
- **Git:** `2.42+`

## Getting Started (Local Development)

1. Install dependencies from the repository root:

   ```bash
   npm ci
   ```

2. Configure environment variables (optional for Local 1v1 and AI Bots; required for live Supabase Auth and PostgreSQL persistence — see [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md)):

   ```bash
   cp .env.example apps/web/.env.local
   cp .env.example apps/server/.env
   ```

   Never commit `.env` or `.env.local` files, and never place `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL` in `NEXT_PUBLIC_*` variables.

3. Run workspace verification commands:

   ```bash
   npm run lint
   npm run typecheck
   npm run test
   npm run build
   npm run test:e2e
   ```

4. Start local development servers in separate terminals:

   ```bash
   npm run dev:server
   npm run dev:web
   ```

   - Web app: `http://localhost:3000`
   - Server health check: `http://localhost:3001/health`

## Documentation & Governance

- [docs/AGENTS.md](./docs/AGENTS.md) — AI coding policy & gate discipline
- [docs/MVP_SCOPE.md](./docs/MVP_SCOPE.md) — P0 inclusions and explicit exclusions
- [docs/API_SPECIFICATION.md](./docs/API_SPECIFICATION.md) — HTTP REST contracts
- [docs/SOCKET_EVENTS.md](./docs/SOCKET_EVENTS.md) — Socket.IO realtime events
- [docs/MATCHMAKING.md](./docs/MATCHMAKING.md) — Queue & 15s readiness policy
- [docs/RATING_SYSTEM.md](./docs/RATING_SYSTEM.md) — Elo rating policy (G4)
- [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md) — Free-tier Supabase & migration guide
- [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) — PostgreSQL schema & security model
- [docs/GAME_STATE.md](./docs/GAME_STATE.md) — Authoritative clocks, moves & adjudication
- [docs/ZERO_BUDGET.md](./docs/ZERO_BUDGET.md) — ₹0 infrastructure & quota guardrails

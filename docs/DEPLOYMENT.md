# ChessMuse — Zero-Budget Deployment & Hosting Architecture

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |
| Budget | ₹0 |

## 1. Free-Tier Hosting Evaluation (Verified Official Documentation)

| Provider | Free Entitlement | Regions | WebSockets / Runtime | Key Constraints & Risks |
|---|---|---|---|---|
| **Render (Free Web Service)** | 512 MB RAM, 750 instance hrs/mo, 5 GB outbound bandwidth/mo (Hobby) | **Singapore**, Oregon, Ohio, Virginia, Frankfurt | Persistent Node.js + Socket.IO supported on single port (`10000`) | Spins down after 15m idle (~1m cold start); no Tokyo region (Singapore is closest AP region to Supabase Tokyo). |
| **Koyeb (Free Web Service)** | 512 MB RAM, 0.1 vCPU, 2 GB SSD (1 service) | **Frankfurt (FRA), Washington D.C. (WAS) only** | Native WebSockets (12h max duration), 1h scale-to-zero | Tokyo & Singapore are **paid plans only** — unsuitable for Tokyo DB co-location. |
| **Cloudflare Workers (`@opennextjs/cloudflare`)** | 100k requests/day, 128 MB RAM, 10 ms CPU/invocation, 3 MiB compressed Worker limit | Global edge | Next.js App Router SSR via OpenNext (`nodejs_compat`); static assets served free | 3 MiB gzipped Worker limit & 10 ms CPU limit require keeping Stockfish WASM/board client-side only. |
| **Supabase (Free Tier)** | 500 MB DB, 5 GB egress, Supavisor session pooler (`pool_size: 15`) | `ap-northeast-1` (Tokyo) | PostgreSQL + Auth | Pauses after 7 days inactivity; built-in SMTP has tight hourly email limits for public signup. |

## 2. Recommended ₹0 Architecture
- **Frontend (`@chessmuse/web`):** Deploy to Cloudflare Workers via `@opennextjs/cloudflare` (`1.20.19`) using `apps/web/wrangler.jsonc` and `apps/web/open-next.config.ts`, serving `/engine/stockfish-19-lite-single.*` and 50 static assets via `ASSETS`. Verified via `wrangler deploy --dry-run`: **Total Upload `6402.49 KiB` / gzip `1314.64 KiB`** (`1.28 MiB`, well within the 3 MiB Free Plan limit).
- **Backend (`@chessmuse/server`):** Deploy to **Render Free Web Service (Singapore)** using `render.yaml` (`NODE_ENV=production`, `ENABLE_RANKED_QUEUE=false`, `ENABLE_PUBLIC_QUEUES=rapid_10_0`, `MAX_ACTIVE_GAMES=20`).
- **Database & Auth:** Existing Supabase project (`ap-northeast-1`).

## 3. Latency & 2-RTT Optimization
- **G3 Baseline (India → Tokyo, 5-RTT):** `p50 = 3127.21 ms`, `p95 = 5588.50 ms`
- **G4 Optimized (India → Tokyo, 4-RTT + warm pool):** `p50 = 790.17 ms`, `p95 = 1370.55 ms`
- **G5 Optimized (India → Tokyo, 2-RTT `commit_game_command`):** `p50 = 492.05 ms`, `p95 = 804.53 ms` (`poolWait p95 = 295.2 ms`, `read p95 = 150.6 ms`, `write p95 = 148.8 ms`)
- **Production Target:** `< 500 ms` p95 must be verified from Render Singapore once deployed before enabling `ENABLE_RANKED_QUEUE=true`.

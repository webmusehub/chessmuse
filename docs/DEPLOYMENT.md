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

## 2. Recommended ₹0 Architecture (Deployed Staging)
- **Frontend (`@chessmuse/web`):** Deployed to Cloudflare Workers (`https://chessmuse.webmusehub.workers.dev`) via `@opennextjs/cloudflare` (`1.20.19`) using `apps/web/wrangler.jsonc` (`name: "chessmuse"`, `workers_dev: true`, `preview_urls: false`) and `apps/web/open-next.config.ts`, serving `/engine/stockfish-19-lite-single.*` and 50 static assets via `ASSETS`. Verified via `wrangler deploy --dry-run`: **Total Upload `6402.49 KiB` / gzip `1314.64 KiB`** (`1.28 MiB`, well within the 3 MiB Free Plan limit).
- **Backend (`@chessmuse/server`):** Deployed to **Render Free Web Service (Singapore)** (`https://chessmuse-server.onrender.com`) using `render.yaml` (`NODE_ENV=production`, `ENABLE_RANKED_QUEUE=false`, `ENABLE_PUBLIC_QUEUES=rapid_10_0`, `MAX_ACTIVE_GAMES=20`).
- **Database & Auth:** Existing Supabase project (`mwpdpgtpshshacaqdkik`, `ap-northeast-1` Tokyo). `site_url` set to `https://chessmuse.webmusehub.workers.dev` with production & `http://localhost:3000` redirect URLs pushed via `supabase config push`.

## 3. Latency & 2-RTT Optimization
- **G3 Baseline (India → Tokyo, 5-RTT):** `p50 = 3127.21 ms`, `p95 = 5588.50 ms`
- **G4 Optimized (India → Tokyo, 4-RTT + warm pool):** `p50 = 790.17 ms`, `p95 = 1370.55 ms`
- **G5 Optimized (India → Tokyo, 2-RTT `commit_game_command`):** `p50 = 492.05 ms`, `p95 = 804.53 ms`
- **G5 1-RTT Cached-Read Optimization (India → Tokyo `verify:live`):** `p50 = 301.80 ms`, `p95 = 521.36 ms` (`txTotal p50 = 196.7 ms`, `txTotal p95 = 391.2 ms`)
- **G5 Deployed Render Singapore (`https://chessmuse-server.onrender.com`) 20-game / 40-player WSS Load Test (from India):** `p50 = 502.95 ms`, `p95 = 701.16 ms`, `p99 = 701.31 ms`, `/health` `352.8 ms`, `RSS = 80 MB`
- **Note:** Under a 20-game simultaneous burst from India, cross-region India→Singapore WSS RTT + Singapore→Tokyo DB RTT places p95 at `701.16 ms` (8x faster than G3, though still above the `500 ms` p95 target under simultaneous 20-game burst). Public ranked matchmaking (`ENABLE_RANKED_QUEUE=false`) remains disabled.

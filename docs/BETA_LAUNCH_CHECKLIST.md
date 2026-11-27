# ChessMuse — Public Beta Launch Checklist (Max 100 Pilot Users)

| Field | Value | Status |
|---|---|---|
| Core Gameplay | Local 1v1, Stockfish WASM AI, Online Casual, Private Friend Rooms | Verified Locally |
| Ratings & History | K=32 Elo, floor 100, profiles, leaderboards, `/history`, `/games/[id]` replay + PGN | Verified Locally |
| Security & RBAC | RLS on 15 `chess_private` tables, `/admin` RBAC, immediate socket disconnect on ban, `0` npm vulns | Verified Locally |
| Moderation & Fair Play | `/api/v1/reports`, `/admin` console, `FairPlayService` (no auto-ban), append-only `moderation_audit` | Verified Locally |
| Licensing & Legal | Stockfish GPL-3.0 `Copying.txt` + `THIRD_PARTY_NOTICES.md`; `/privacy`, `/terms`, `/help` drafts | Legal Review Pending |
| Initial Beta Scope | `ENABLE_PUBLIC_QUEUES=rapid_10_0`, `ENABLE_RANKED_QUEUE=false`, `MAX_ACTIVE_GAMES=20` | Configured |
| Production CORS | Render `ALLOWED_ORIGINS=https://chessmuse.webmusehub.workers.dev,http://localhost:3000` | **Pending Render Redeploy (currently 403)** |
| Production Latency | Deployed Render Singapore → Supabase Tokyo 20-game burst (`p50=502.95 ms`, `p95=701.16 ms`) | **Above 500ms p95 target under burst** |
| Auth Email Quotas | Supabase built-in SMTP `email_sent = 2/hr` (`supabase/config.toml`) | **Use controlled invite-only beta** |
| Founder Approval | Explicit sign-off before public deployment & DNS/redirect cutover | **Awaiting Founder** |

# ChessMuse — Public Beta Launch Checklist (Max 100 Pilot Users)

| Field | Value | Status |
|---|---|---|
| Core Gameplay | Local 1v1, Stockfish WASM AI, Online Casual, Private Friend Rooms | Verified Locally |
| Ratings & History | K=32 Elo, floor 100, profiles, leaderboards, `/history`, `/games/[id]` replay + PGN | Verified Locally |
| Security & RBAC | RLS on 15 `chess_private` tables, `/admin` RBAC, immediate socket disconnect on ban, `0` npm vulns | Verified Locally |
| Moderation & Fair Play | `/api/v1/reports`, `/admin` console, `FairPlayService` (no auto-ban), append-only `moderation_audit` | Verified Locally |
| Licensing & Legal | Stockfish GPL-3.0 `Copying.txt` + `THIRD_PARTY_NOTICES.md`; `/privacy`, `/terms`, `/help` drafts | Legal Review Pending |
| Initial Beta Scope | `ENABLE_PUBLIC_QUEUES=rapid_10_0`, `ENABLE_RANKED_QUEUE=false`, `MAX_ACTIVE_GAMES=20` | Configured |
| Production Latency | Deployed Render Singapore → Supabase Tokyo `< 500 ms` p95 move ack | **Pending Deployment** |
| Auth Email Quotas | Verify Supabase Auth SMTP / rate limits for up to 100 beta signups | **Pending Pre-Launch Check** |
| Founder Approval | Explicit sign-off before public deployment & DNS/redirect cutover | **Awaiting Founder** |

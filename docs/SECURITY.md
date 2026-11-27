# ChessMuse — Security Architecture & Audit

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |

## 1. Trust Boundaries
- **Frontend (`@chessmuse/web`):** Untrusted presentation layer. Holds only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_SOCKET_URL`. Never receives `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL`.
- **Backend (`@chessmuse/server`):** Sole authority for chess rules, monotonic clocks, ratings, invitations, and moderation. Fails closed in `NODE_ENV=production` if `DATABASE_URL`, `SUPABASE_URL`, or `SUPABASE_SERVICE_ROLE_KEY` is missing or database warm-up fails.
- **Database (`chess_private` schema):** Revoked from `public`, `anon`, and `authenticated`. Accessed exclusively via restricted `chess_backend` role with RLS enabled across all 15 tables and append-only/immutability triggers (`202611260004_invariants.sql`).

## 2. Controls Verified in G5
- **Authentication & Token Revocation:** `SupabaseTokenVerifier` validates Bearer JWTs via `supabase.auth.getUser(token)`, respects JWT `exp`, caches by SHA-256 token hash for at most 30s, and immediately purges cached entries via `invalidatePlayer(playerId)` when a suspension or ban is issued.
- **Socket.IO Enforcement:** Handshake requires valid JWT; issuing `online_suspension` or `account_ban` immediately disconnects all active sockets in `user:<playerId>` (`io.in('user:' + playerId).disconnectSockets(true)`).
- **Rate Limiting:** `/api` (120 req/min), `/api/v1/reports` (10 req/15min), and per-socket command sliding window (25 commands/5s).
- **Input & SQL Safety:** Strict Zod schemas (`z.strictObject`), parameterized SQL queries (`$1..$N`), `helmet()` headers, explicit `ALLOWED_ORIGINS` CORS, `32kb` JSON/socket payload caps.
- **Invitation Security:** 128-bit cryptographic tokens stored as SHA-256 hashes; atomic single redemption; self-redemption and third-party reuse rejected.
- **Dependency Audit:** `npm audit` verified at `0` vulnerabilities.

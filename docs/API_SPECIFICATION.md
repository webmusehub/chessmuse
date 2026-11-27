# ChessMuse — HTTP API Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Gate G3 Baseline |
| Base Path | `/api/v1` |
| Auth | Supabase JWT (`Authorization: Bearer <token>`) |
| References | `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `GAME_STATE.md`, `@chessmuse/contracts` |

## 1. Conventions & Error Envelope

All endpoints accept and return `application/json` (max body size `32kb` unless noted).  
Errors use a single stable envelope (`ApiErrorEnvelopeSchema` in `@chessmuse/contracts`):

```json
{
  "error": {
    "code": "NOT_AUTHORIZED",
    "message": "Authentication required",
    "correlationId": "req_12345"
  }
}
```

Standard error codes: `ILLEGAL_MOVE`, `NOT_YOUR_TURN`, `STALE_VERSION`, `GAME_ENDED`, `NOT_STARTED`, `INVALID_CLAIM`, `NOT_AUTHORIZED`, `RATE_LIMITED`, `TEMPORARILY_UNAVAILABLE`, `VALIDATION_ERROR`, `INTERNAL_ERROR`.

## 2. Public Endpoints

| Method | Path | Gate | Description |
|---|---|---|---|
| `GET` | `/health` | G0/G3 | Returns `{ status: "ok", service: "@chessmuse/server", uptimeMs, activeGames, persistenceMode }`. Exposes no secrets. |
| `GET` | `/api/v1/queue/config` | G3 | Returns server-enabled matchmaking pools (`rapid_10_0` casual enabled; `rankedEnabled: false` until G4). |
| `GET` | `/api/v1/leaderboards` | G4 | Paginated public rankings (`category`, `cursor`, `limit <= 50`). |
| `GET` | `/api/v1/profiles/:handle` | G4 | Allowlisted public profile (`handle`, `displayName`, `bio`, `avatarKey`, `ratings`, aggregate W/D/L). Never returns `email` or `auth_user_id`. |

## 3. Authenticated Player Endpoints

All endpoints below require a valid Supabase Bearer JWT verified server-side. Identity is derived strictly from the verified token `sub`, never from request body `userId` or `playerId`.

| Method | Path | Gate | Description |
|---|---|---|---|
| `GET` | `/api/v1/me` | G3 | Returns authenticated player's profile, preferences, and any active game seat (`activeGameId`). |
| `PUT` | `/api/v1/me/profile` | G3/G4 | Updates allowlisted fields (`handle` on onboarding, `displayName`, `bio`). Rejects `status`, `roles`, or `ratings`. |
| `PUT` | `/api/v1/me/preferences` | G4 | Updates owner-only display preferences (`theme`, `boardTheme`, `soundEnabled`, `showCoordinates`, `reducedMotion`). |
| `GET` | `/api/v1/games/:id` | G3 | Returns authorized `GameSnapshot` for a participant (or completed public replay in G4). Returns `403` / `404` without leaking private match existence. |
| `GET` | `/api/v1/games/:id/pgn` | G4 | Returns canonical PGN generated from `game_moves`. |
| `GET` | `/api/v1/history` | G4 | Paginated completed matches for authenticated player (`cursor`, `category`, `result`, `limit <= 50`). |
| `POST` | `/api/v1/invitations` | G4 | Creates expiring private casual room invitation; returns raw token once (stored as SHA-256 hash). |
| `GET` | `/api/v1/invitations/:token` | G4 | Returns minimal room metadata (`category`, `baseMs`, `incrementMs`, `status`, `expiresAt`). |
| `POST` | `/api/v1/invitations/:token/redeem` | G4 | Atomically redeems invitation for distinct authenticated account and creates casual game. |
| `POST` | `/api/v1/reports` | G5 | Submits player/game report (`targetId`, `gameId?`, `category`, `description <= 1000`). Rate-limited. |

## 4. Staff Moderation Endpoints (Gate G5)

Protected by `staff_roles` (`moderator` / `admin`). Ordinary players receive `403 NOT_AUTHORIZED`.

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/api/v1/admin/reports` | Moderator+ | Paginated moderation queue. |
| `POST` | `/api/v1/admin/reports/:id/resolve` | Moderator+ | Records review outcome & optional sanction (`warning`, `online_suspension`, `account_ban`) with mandatory `reason` and append-only `moderation_audit` row. |
| `POST` | `/api/v1/admin/roles` | Admin | Grants/revokes `moderator` role with audit record. |

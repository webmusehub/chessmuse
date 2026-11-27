# ChessMuse — Administration & Moderation PRD

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |
| Route | `/admin` |
| Backend Endpoints | `/api/v1/admin/*`, `POST /api/v1/reports` |

## 1. Purpose
Provide an authenticated, role-gated administration and moderation console for reviewing player reports, inspecting fair-play evidence indicators, managing sanctions, inspecting matches, and toggling runtime beta safety controls without modifying historical chess outcomes or ratings.

## 2. Implemented Modules
1. **Overview:** Real database counts (`totalUsers`, `activeUsers`, `activeMatches`, `completedMatches`, `rankedMatches`, `casualMatches`, `privateMatches`, `pendingReports`, `openFairPlayFlags`, `suspendedAccounts`), server health (`uptimeMs`, `memoryRssMb`, `heapUsedMb`, `persistenceMode`), and database row metrics.
2. **User Management:** Search/filter directory, inspect user sanctions and fair-play flags, issue `warning` / `online_suspension` / `account_ban` with mandatory audit reason, and revoke sanctions with audit reason.
3. **Match Management:** Inspect active, completed, and flagged matches with direct links to `/games/[id]` replay. Completed results and rating events are immutable at both service and PostgreSQL trigger levels.
4. **Report & Fair-Play Management:** Filter reports (`open`, `reviewing`, `resolved`, `dismissed`), record moderator notes, resolve/dismiss with optional sanction, and review/dismiss automated fair-play evidence indicators.
5. **System Settings (Admin-only):** Toggle `maintenanceMode`, `registrationEnabled`, `rankedEnabled`, `maxActiveGames`, and `enabledPresets` with mandatory audit reason and append-only `moderation_audit` logging.

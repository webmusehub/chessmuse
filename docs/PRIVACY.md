# ChessMuse — Privacy & Data Retention Policy

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 (Pre-Launch Draft — Requires Legal Review) |

## 1. Data Minimization
- **Collected:** Supabase Auth email/credentials, public handle, optional display name/bio, display preferences, online game moves/clocks, Elo ratings, and moderation records.
- **Not Collected:** Phone numbers, dates of birth, college ID documents, payment cards, or third-party ad trackers.
- **Local/AI Modes:** Same-device 1v1 and Stockfish WASM AI matches execute locally in the browser and are never written to PostgreSQL.

## 2. Access & Disclosure Controls
- `auth_user_id`, email addresses, raw invitation tokens, and `reporter_id` are never returned by public profile, leaderboard, or replay endpoints.
- Staff moderation actions are recorded in `chess_private.moderation_audit` (append-only).

## 3. Account Deletion & Retention
- Upon verified deletion request, `auth_user_id` is unlinked, profile status is set to `'deleted'`, public bio/display name are anonymized, active seats/invitations are cleared, and historical game records remain anonymized to preserve opponent match history.

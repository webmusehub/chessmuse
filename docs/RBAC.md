# ChessMuse — Role-Based Access Control (RBAC)

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |

## 1. Roles (`chess_private.staff_roles`)
| Role | Capabilities |
|---|---|
| `player` (default) | Play matches, manage own profile/preferences, submit reports, view public profiles/leaderboards and own history. |
| `moderator` | Access `/admin` Overview, Users, Matches, Reports, and Fair-Play Flags; issue/revoke warnings, suspensions, and bans with audit reasons. |
| `admin` | All `moderator` capabilities plus `/api/v1/admin/settings` (maintenance mode, registration toggle, queue/capacity limits, ranked toggle) and `/api/v1/admin/audit`. |

## 2. Enforcement Rules
- Every `/api/v1/admin/*` route enforces `requireStaff(req, res, allowedRoles)` server-side against `chess_private.staff_roles`.
- Public signup and `PUT /api/v1/me/profile` cannot set or modify `staff_roles`.
- Self-sanctioning is rejected (`400 VALIDATION_ERROR`).

## 3. Bootstrapping the Founder Administrator
Run the CLI bootstrap script against an existing active account:
```sh
npm run bootstrap:admin --workspace=@chessmuse/server -- <handle>
```
This inserts `(player_id, 'admin')` into `chess_private.staff_roles` and writes a `bootstrap_admin` entry into `chess_private.moderation_audit`.

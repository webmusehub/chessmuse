# ChessMuse — Database Schema

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 25 November 2026 |
| Status | Proposed / idea stage / pre-MVP |
| Database | Supabase PostgreSQL |
| Budget | ₹0 incremental expenditure; free tier only |
| Dependencies | PRODUCT_OVERVIEW.md, PRD.md, MVP_SCOPE.md, SRS.md, ARCHITECTURE.md, TECH_STACK.md |

## 1. Scope and ownership

Persist authenticated human online games, invitations, player profiles, settings, ratings and moderation. Local and bot gameplay stays on device for MVP and never affects competitive ratings. Matchmaking queues remain in server memory. Built-in tournaments, clubs, puzzles, spectators and analysis are P1/P2, not migration prerequisites. No payment, wallet, deposit or withdrawal tables.

Supabase Auth owns credentials and identity. Express/Socket.IO game service owns authoritative mutations. PostgreSQL provides atomic commits, constraints and durable recovery. Clients never submit trusted ratings, clocks, results, roles or FEN snapshots. This document proposes migrations; no live database has been provisioned or modified.

## 2. Entity relationships

```mermaid
erDiagram
 AUTH_USERS ||--o| PROFILES : owns
 PROFILES ||--o| PREFERENCES : configures
 PROFILES ||--o{ GAMES : plays_white
 PROFILES ||--o{ GAMES : plays_black
 GAMES ||--o{ GAME_MOVES : contains
 GAMES ||--o{ GAME_COMMANDS : deduplicates
 PROFILES ||--o{ INVITATIONS : creates
 GAMES o|--o| INVITATIONS : allocated_to
 PROFILES ||--o{ RATINGS : owns
 RATINGS ||--o{ RATING_EVENTS : records
 GAMES ||--o{ RATING_EVENTS : produces
 PROFILES ||--o{ REPORTS : submits
 PROFILES ||--o{ SANCTIONS : receives
 PROFILES ||--o{ STAFF_ROLES : assigned
 PROFILES ||--o{ MODERATION_AUDIT : acts
```

Auth identities map to separate immutable application player IDs. This allows reviewed account deletion/anonymization without destroying game history. All timestamps use timestamptz (UTC in transport); durations use integer milliseconds; primary IDs use UUID. Public handles are lowercase ASCII 3–24 characters, proposed pending onboarding review. Display names may contain Unicode. Never store passwords or access tokens in app tables.

## 3. Migration 001 — Core schema (proposed SQL)

Use a new development project first. Save this SQL as `supabase/migrations/<timestamp>_core.sql`. Do not run against production without review. All tables live in a non-exposed `chess_private` schema; application reads and writes go through the authenticated backend in MVP. No browser SQL access is required.

```sql
begin;
create schema chess_private;
revoke all on schema chess_private from public, anon, authenticated;
set local search_path = chess_private, pg_catalog;

create type game_status as enum ('active','completed','aborted');
create type game_mode as enum ('public','private');
create type rating_category as enum ('bullet','blitz','rapid');
create type result_code as enum ('1-0','0-1','1/2-1/2','*');
create type invite_status as enum ('open','consumed','cancelled','expired');
create type report_status as enum ('open','reviewing','resolved','dismissed');

create table profiles (
 id uuid primary key default gen_random_uuid(),
 auth_user_id uuid unique references auth.users(id) on delete set null,
 handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
 display_name text not null check (char_length(display_name) between 1 and 50),
 bio text not null default '' check (char_length(bio) <= 300),
 avatar_key text check (char_length(avatar_key) <= 120),
 status text not null default 'active' check (status in ('active','disabled','deleted')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz,
 check (status <> 'deleted' or (auth_user_id is null and deleted_at is not null))
);
create table preferences (
 player_id uuid primary key references profiles(id),
 theme text not null default 'dark' check (theme in ('dark','light','system')),
 board_theme text not null default 'walnut' check (board_theme in ('walnut','forest','slate','violet')),
 sound_enabled boolean not null default true,
 show_coordinates boolean not null default true,
 reduced_motion boolean not null default false,
 updated_at timestamptz not null default now()
);
create table games (
 id uuid primary key default gen_random_uuid(),
 white_id uuid not null references profiles(id),
 black_id uuid not null references profiles(id),
 mode game_mode not null,
 category rating_category not null,
 rated boolean not null default false,
 status game_status not null default 'active',
 initial_fen text not null,
 current_fen text not null,
 ply integer not null default 0 check (ply >= 0),
 version bigint not null default 0 check (version >= 0),
 base_ms integer not null check (base_ms between 1000 and 3600000),
 increment_ms integer not null check (increment_ms between 0 and 60000),
 white_ms bigint not null check (white_ms >= 0),
 black_ms bigint not null check (black_ms >= 0),
 active_color char(1) check (active_color in ('w','b')),
 clock_anchor_at timestamptz,
 pending_draw_by uuid references profiles(id),
 result result_code,
 termination text check (termination in ('checkmate','resign','timeout','timeout_insufficient_mating_material','stalemate','dead_position','draw_agreement','threefold_claim','fifty_move_claim','fivefold','seventyfive_move','interrupted','cancelled')),
 started_at timestamptz not null default now(),
 ended_at timestamptz,
 rematch_of uuid references games(id),
 check (white_id <> black_id),
 check (mode <> 'private' or not rated),
 check (pending_draw_by is null or pending_draw_by in (white_id,black_id)),
 check ((status = 'active' and result is null and termination is null and ended_at is null and active_color is not null and clock_anchor_at is not null)
 or (status = 'completed' and result in ('1-0','0-1','1/2-1/2') and termination is not null and termination not in ('interrupted','cancelled') and ended_at is not null and active_color is null and clock_anchor_at is null)
 or (status = 'aborted' and result = '*' and termination in ('interrupted','cancelled') and ended_at is not null and active_color is null and clock_anchor_at is null)),
 check (ended_at is null or ended_at >= started_at),
 check (status = 'active' or pending_draw_by is null),
 check (char_length(initial_fen) between 1 and 200 and char_length(current_fen) between 1 and 200)
);
-- Explicit non-null checks prevent SQL UNKNOWN from passing terminal checks.
alter table games add constraint terminal_fields_required check (
 status = 'active' or (result is not null and termination is not null and ended_at is not null)
);

create table game_commands (
 game_id uuid not null references games(id),
 command_id uuid not null,
 actor_id uuid references profiles(id), -- null only for internal timer/system actions
 command_type text not null check (command_type in ('move','resign','offer_draw','accept_draw','decline_draw','claim_draw','timeout','abort')),
 request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
 expected_version bigint check (expected_version >= 0),
 outcome text not null check (outcome in ('accepted','rejected')),
 response jsonb not null check (jsonb_typeof(response) = 'object' and octet_length(response::text) <= 16384),
 committed_at timestamptz not null default now(),
 primary key (game_id,command_id)
);
create table game_moves (
 game_id uuid not null references games(id),
 ply integer not null check (ply > 0),
 command_id uuid not null,
 player_id uuid not null references profiles(id),
 uci text not null check (uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
 san text not null check (char_length(san) between 1 and 20),
 fen_after text not null check (char_length(fen_after) between 1 and 200),
 white_ms bigint not null check (white_ms >= 0),
 black_ms bigint not null check (black_ms >= 0),
 played_at timestamptz not null default now(),
 primary key (game_id,ply),
 unique (game_id,command_id),
 foreign key (game_id,command_id) references game_commands(game_id,command_id)
);
create table active_game_seats (
 player_id uuid primary key references profiles(id),
 game_id uuid not null references games(id),
 color char(1) not null check (color in ('w','b')),
 unique (game_id,color)
);
create table invitations (
 id uuid primary key default gen_random_uuid(),
 creator_id uuid not null references profiles(id),
 token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
 category rating_category not null,
 base_ms integer not null check (base_ms between 1000 and 3600000),
 increment_ms integer not null check (increment_ms between 0 and 60000),
 status invite_status not null default 'open',
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 redeemed_by uuid references profiles(id),
 redeemed_at timestamptz,
 game_id uuid unique references games(id),
 check (expires_at > created_at),
 check (redeemed_by is null or redeemed_by <> creator_id),
 check ((status = 'consumed' and redeemed_by is not null and redeemed_at is not null and game_id is not null)
 or (status <> 'consumed' and redeemed_by is null and redeemed_at is null and game_id is null))
);
create table ratings (
 player_id uuid not null references profiles(id),
 category rating_category not null,
 rating integer not null default 1200 check (rating >= 0),
 games_played integer not null default 0 check (games_played >= 0),
 version bigint not null default 0 check (version >= 0),
 updated_at timestamptz not null default now(),
 primary key (player_id,category)
);
create table rating_events (
 game_id uuid not null references games(id),
 player_id uuid not null,
 category rating_category not null,
 rating_before integer not null check (rating_before >= 0),
 rating_after integer not null check (rating_after >= 0),
 delta integer generated always as (rating_after-rating_before) stored,
 opponent_rating_before integer not null check (opponent_rating_before >= 0),
 score numeric(2,1) not null check (score in (0,0.5,1)),
 k_factor integer not null check (k_factor > 0),
 algorithm_version text not null,
 created_at timestamptz not null default now(),
 primary key (game_id,player_id,category),
 foreign key (player_id,category) references ratings(player_id,category)
);
commit;
```

### Core data dictionary

| Table | Owner/write authority | Key invariants |
|---|---|---|
| profiles | Account service | Unique identity and handle; no credentials or roles |
| preferences | Account service | Owner-only validated fields |
| games | Game coordinator | Distinct participants; lifecycle, snapshot, version and terminal outcome |
| game_commands | Game coordinator | Idempotency key; actor and payload hash bound to response |
| game_moves | Game coordinator | Append-only; contiguous ply; accepted move and full position |
| active_game_seats | Game coordinator | At most one active online match per player |
| invitations | Invitation service | Expiring hashed token; single atomic consumption |
| ratings | Rating service | One row per player/category; versioned update |
| rating_events | Rating service | Exactly one event per eligible game/player/category |

The SQL constraints are necessary but not sufficient for legal chess. The service must enforce participant identity, contiguous move numbering, color-to-player mapping, command semantics, approved time controls, legal FEN and move history, result consistency and rating eligibility. No client direct writes. The time-control bounds above are defensive ceilings, not a promise to expose every possible control.

## 4. Migration 002 — Moderation and indexes

```sql
begin;
set local search_path = chess_private, pg_catalog;
create table staff_roles (
 player_id uuid not null references profiles(id),
 role text not null check (role in ('moderator','admin')),
 granted_by uuid references profiles(id),
 granted_at timestamptz not null default now(),
 primary key (player_id,role)
);
create table reports (
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references profiles(id),
 target_id uuid not null references profiles(id),
 game_id uuid references games(id),
 category text not null check (category in ('suspected_cheating','harassment','abuse','other')),
 description text not null default '' check (char_length(description) <= 1000),
 status report_status not null default 'open',
 assigned_to uuid references profiles(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 check (reporter_id <> target_id)
);
create table sanctions (
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null references profiles(id),
 issued_by uuid not null references profiles(id),
 report_id uuid references reports(id),
 kind text not null check (kind in ('warning','online_suspension','account_ban')),
 reason text not null check (char_length(reason) between 1 and 1000),
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 revoked_at timestamptz,
 revoked_by uuid references profiles(id),
 check (ends_at is null or ends_at > starts_at),
 check ((revoked_at is null) = (revoked_by is null))
);
create table moderation_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references profiles(id),
 target_id uuid references profiles(id),
 report_id uuid references reports(id),
 sanction_id uuid references sanctions(id),
 action text not null check (char_length(action) between 1 and 80),
 reason text not null check (char_length(reason) between 1 and 1000),
 created_at timestamptz not null default now()
);
create index games_white_history on games(white_id,started_at desc,id desc);
create index games_black_history on games(black_id,started_at desc,id desc);
create index games_active on games(id) where status='active';
create index commands_age on game_commands(committed_at);
create index invites_creator on invitations(creator_id,created_at desc);
create index invites_expiry on invitations(expires_at) where status='open';
create index rating_leaderboard on ratings(category,rating desc,player_id) where games_played > 0;
create index rating_events_player on rating_events(player_id,category,created_at desc,game_id);
create index reports_queue on reports(status,created_at,id);
create index reports_reporter on reports(reporter_id,created_at desc);
create index sanctions_player on sanctions(player_id,starts_at desc) where revoked_at is null;
create index audit_target on moderation_audit(target_id,created_at desc);
commit;
```

Staff roles are separate from user-editable profiles. A reviewed administrative bootstrap assigns the first admin; no public signup can set staff permissions. Moderators cannot grant roles. A warning alone does not block gameplay. Active suspensions and bans must be checked on socket authentication, queue entry, room redemption and relevant commands. Do not silently award losses on moderation actions; use the approved game adjudication policy. Reports do not automatically establish cheating.

## 5. Migration 003 — Security baseline and database roles

The backend uses a direct PostgreSQL connection or compatible Supabase pooler and explicit transactions. Choose a dedicated non-owner login role at provisioning time; never use a browser service key or owner connection for routine gameplay. Keep migration credentials separate. The following grants assume a new project and a database administrator able to create roles; verify managed-service permissions locally before applying. Provision the password separately in a secret store, never in SQL committed to Git.

```sql
begin;
create role chess_backend nologin noinherit;
grant usage on schema chess_private to chess_backend;
revoke all on all tables in schema chess_private from public, anon, authenticated;
revoke all on all sequences in schema chess_private from public, anon, authenticated;
revoke execute on all functions in schema chess_private from public, anon, authenticated;
-- Enable RLS even though this schema is not exposed by PostgREST.
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='chess_private' loop
  execute format('alter table chess_private.%I enable row level security',t.tablename);
  execute format('create policy backend_access on chess_private.%I for all to chess_backend using (true) with check (true)',t.tablename);
 end loop;
end $$;
grant select on all tables in schema chess_private to chess_backend;
grant insert on chess_private.profiles, chess_private.preferences,
 chess_private.games, chess_private.game_commands, chess_private.game_moves,
 chess_private.active_game_seats, chess_private.invitations, chess_private.ratings,
 chess_private.rating_events, chess_private.reports, chess_private.sanctions,
 chess_private.moderation_audit to chess_backend;
grant update on chess_private.profiles, chess_private.preferences,
 chess_private.games, chess_private.invitations, chess_private.ratings,
 chess_private.reports, chess_private.sanctions to chess_backend;
grant delete on chess_private.active_game_seats to chess_backend;
-- No runtime UPDATE/DELETE on moves, commands, rating events or audit.
-- No runtime INSERT/UPDATE/DELETE on staff_roles; separate controlled admin workflow.
alter default privileges in schema chess_private revoke execute on functions from public;
commit;
```

Create a login role separately and grant membership in `chess_backend`; use `SET LOCAL ROLE chess_backend` inside transactions if membership is non-inheriting. Verify the login cannot access unrelated schemas or bypass RLS. Do not expose `chess_private` in Supabase API settings. The broad backend RLS policy is a service boundary, **not per-user authorization**: verified token identity and object permissions must be enforced by backend endpoints. Future browser-direct data access requires separate reviewed views/RLS and grants; never simply expose these tables. Do not use security-definer functions without fixed search paths, explicit authorization and revoked public execution. The backend credential is sensitive even with limited grants; restrict network access when supported, rotate on compromise, and redact logs.

| Operation | Guest | Player | Moderator | Admin |
|---|---|---|---|---|
| Public profile/leaderboard projection | Read | Read | Read | Read |
| Private preferences | No | Own only | Own only | Own only |
| Active game/history/replay | No | Participant only | Case-specific access | Audited case-specific access |
| Authoritative moves/results/ratings | No | Commands only | No direct edit | No direct edit |
| Invitations | No | Create/redeem own or valid token | Same | Same |
| Reports | No | Submit; own status projection | Assigned/permitted review | Authorized review |
| Sanctions and audit | No | Own sanction notice only | Scoped actions | Scoped actions |
| Grant staff role | No | No | No | Controlled administrative workflow |

## 6. Transaction protocols

### 6.1 Onboarding
Verify Supabase access token on the server; use its subject, not a request-supplied ID. Insert profile and preferences in one transaction. Handle uniqueness violations as a conflict rather than overwriting existing handles. Create default rating rows lazily or in the same transaction, consistently. Do not show unplayed ratings on the leaderboard. Reject disabled/deleted accounts. Check auth identity and app profile are mapped exactly once.

### 6.2 Game creation and invitation redemption
Acquire player locks in deterministic UUID order; confirm both accounts are active, eligible and not already seated. Insert game with standard start FEN, approved controls and clock anchor; insert both seats atomically. Invitation redemption additionally locks the invitation row, checks expiry with server time, validates token hash and different creator/joiner, then consumes the invitation within the same transaction. Generate invitation tokens with at least 128 bits of cryptographic randomness; store only SHA-256 hash. Avoid logging plaintext URLs/tokens. For a lost redemption response, same authenticated redeemer can recover existing game ID without creating another game. Matchmaking queue is not a source of durable truth; remove paired entries after commit, recover from seats if acknowledgement is lost.

### 6.3 Online move acceptance
1. Authenticate and authorize actor; serialize commands per game. Capture server receipt time, not client timestamps.
2. Begin transaction, lock game row with SELECT FOR UPDATE. Check existing command ID first; same actor/type/hash returns stored outcome; mismatch is rejected. A stale new command must not overwrite state.
3. Verify active state, expected version, turn and deadline; reconstruct legal chess history (FEN alone cannot establish repetition). Calculate elapsed time and increment according to GAME_STATE.md when approved.
4. Validate legal move via shared chess domain; derive SAN, UCI, resulting FEN and clocks. Determine terminal state if applicable.
5. Insert accepted command record and move, update snapshot/ply/version. Store bounded response without private information. For a rejected authorized command, store bounded outcome only within rate limits; do not let arbitrary unauthenticated traffic fill command storage.
6. If terminal, finalize result, remove seats, and apply eligible rating events in the same transaction. Commit before acknowledgement or broadcast. Never publish uncommitted game state.
7. On uncertain commit, look up command key; retry boundedly only if safe. On persistence failure show degraded service and do not accept further unsafe moves.

Game coordinator is the sole mutation service; direct SQL is not a substitute for the chess domain. For database defense in depth, migration 004 should add tested triggers or restricted transaction functions for append-only records, terminal immutability, seat/participant alignment, contiguous ply and legal state transitions. Do not consider public beta ready until these invariants and service checks are tested. No silent correction of terminal history.

### 6.4 Rating finalization
Only completed, eligible public rated human games update ratings. Private games are casual; bot, local, aborted and casual games do not produce rating events. Lock game and both category rating rows in deterministic player order. Use both pre-game-at-finalization ratings for the same computation; define exact rounding and floor in RATING_SYSTEM.md. Proposed defaults: 1200 initial, K=32, separate Bullet/Blitz/Rapid. Compute score from confirmed result, insert both events, update both rating rows/version/game counts and commit together with result. A duplicate finalization sees terminal state or existing events and must not apply twice. Any partial event pair is an integrity incident, not a reason to apply an extra delta. No manual rating changes in MVP.

### 6.5 Reconnect, crash recovery and timers
Read latest committed snapshot and accepted move history for authorized participants. Use persisted clock anchor and remaining time for recovery only where reliable; use monotonic time during a healthy process. If restart cannot safely reconstruct clocks, abort affected active games atomically, clear seats and leave ratings unchanged. Rebuild repetition history from initial position and ordered moves. No invented timeout winner. Recovery must finish before opening matchmaking. Verify clock policies in GAME_STATE.md.

## 7. Read models and pagination

Use explicit column lists. Public profile projection: handle, display name, approved avatar key, bio, public ratings and derived aggregate wins/draws/losses. Never return auth_user_id, email, staff notes, internal account status or raw invitation token. Deleted accounts display an anonymized placeholder in opponent history. Public leaderboard selects active non-deleted profiles with at least one eligible rated game in category; order by rating descending then immutable player ID ascending. Cursor must carry category, rating and player ID; concurrent rating changes may reorder results, so refresh rather than promise a fixed snapshot. History queries use participant filter with `(started_at,id)` descending cursor and bounded limit (default 20, maximum 50 proposed). Replay returns authorized game metadata and ordered accepted moves; generate PGN from canonical history on demand rather than store duplicate PGN blobs. Public profiles must not expose private game IDs or raw histories.

## 8. Privacy, lifecycle and retention

Collect minimum necessary data. Do not store college ID images, phone numbers, birth dates or payment information in MVP. Account deletion requires a controlled workflow: disable account, resolve/abort active games under approved policy, cancel invitations, remove preferences and public bio/avatar, anonymize handle/display name with a unique non-identifying value, clear auth link and remove Auth identity as permitted. Keep historical game participant IDs only under reviewed retention policy. Remove public leaderboard visibility; never promise full erasure if justified retention applies. Audit and reports may contain personal data; access is restricted and retention needs explicit review. Proposed housekeeping: expire invites on access plus periodic cleanup; retain accepted move-linked commands as long as game history, delete rejected commands only after a reviewed retry window (proposed 7 days); review reports and audit retention before launch. Maintenance deletion uses separate privileged audited tooling, not runtime role. Backup/export capability and recovery limits must be verified against free-tier terms. Do not store real user data in test fixtures or public Git repositories.

## 9. Migration and environment workflow

```text
supabase/
  migrations/
    <timestamp>_core.sql
    <timestamp>_moderation_indexes.sql
    <timestamp>_security.sql
    <timestamp>_invariants.sql
  tests/
    schema_constraints.sql
    access_control.sql
    concurrency_cases.md
  seed.sql                 # synthetic local fixtures only
```

Run local Supabase CLI if available and suitable for the machine; otherwise use an isolated free development project, never production. Example local workflow: `supabase init`, `supabase start`, `supabase db reset` (destructive to local test data), then run reviewed database tests. Confirm CLI commands and managed permissions during setup. Keep SQL versioned; never edit applied migrations in shared environments. Use additive changes and tested backfills; for irreversible changes export/verify recovery before rollout. No destructive remote reset. Use bounded connection pools and transaction-compatible driver configuration; verify pooler prepared-statement support. Store `DATABASE_URL` and migration credentials server-only; frontend receives only approved Supabase public auth configuration. Never add a second paid project without approval.

## 10. Acceptance tests and integrity checks

| ID | Test | Expected result |
|---|---|---|
| DB-01 | Concurrent identical handles | Exactly one profile succeeds |
| DB-02 | Browser anon/authenticated access to private schema | Denied |
| DB-03 | Player A requests player B private match | Backend denies |
| DB-04 | Client sends rating/role/clock fields | Reject or ignore by strict allowlist; no mutation |
| DB-05 | Two matches allocate same player concurrently | One seat allocation succeeds; other rolls back |
| DB-06 | Concurrent invitation redemption | Exactly one game allocated |
| DB-07 | Expired/cancelled/self redemption | Rejected |
| DB-08 | Duplicate move with same ID | Same stored response; one move |
| DB-09 | Reused command ID with altered payload or actor | Rejected |
| DB-10 | Illegal move, wrong color or stale version | No state advancement |
| DB-11 | Crash before transaction commit | No partial move/result |
| DB-12 | Lost acknowledgement after commit | Durable command recovery |
| DB-13 | Concurrent game finalization | One result, exactly two eligible rating events |
| DB-14 | Casual/private/aborted game | No rating events |
| DB-15 | Runtime attempts to alter move or audit record | Database permission denied |
| DB-16 | Runtime tries granting itself staff role | Denied |
| DB-17 | Restart with unreliable clock | Aborted result, no ratings, seats cleared |
| DB-18 | Replay with castling/en passant/repetition | Matches canonical history |
| DB-19 | Leaderboard no played games | Empty, no invented entries |
| DB-20 | Account anonymization | History retained as authorized; public identity removed |
| DB-21 | Database unavailable | No unsafe acknowledgements or rating changes |
| DB-22 | Parallel rating updates | No lost update; deterministic locking |
| DB-23 | Terminal game mutation | Rejected by tested invariant guard |
| DB-24 | Seat or event references unrelated participant | Rejected by invariant checks |

Use synthetic players in tests. Test rollback, constraint failures, permissions and concurrency in real PostgreSQL, not only mocked repositories. Measure p95 end-to-end acknowledgement under the proposed 20-game/40-player warm-service load target. Monitor database size, connections, egress and write latency using actual free-tier dashboards. Avoid indefinite debug logs. If quotas approach limits, cap new matches or pause beta onboarding rather than silently incur costs.

## 11. Future schema expansion (not MVP)

P1 may add tournaments, registrations, pairings, standings, college affiliation verification, certificates, puzzle attempts and saved analysis. P2 may add clubs, richer social functions and other chess variants. Every new table requires separate migration, data retention policy, authorization and test coverage. No real-money features are authorized. Do not create placeholder tables or mock production data for these modules.

## 12. Decisions and blockers

- SQL in this specification is a proposed migration baseline, not executed or verified against a live Supabase instance. Managed role provisioning and free-tier capacity need confirmation.
- Invariant triggers/transaction functions in migration 004 still need implementation and review; service checks alone are not the final release gate.
- Exact clock, draw adjudication, time categories and Elo rounding are pending GAME_STATE.md and RATING_SYSTEM.md. The current termination enum is proposed and may need a reviewed migration.
- Account age policy, retention periods, avatar storage and staff bootstrap procedure need approval. Public leaderboard eligibility and profile visibility are proposed defaults.
- Backend-only database access was selected for simpler trust boundaries; browser-direct access is not required. No paid infrastructure, Redis or paid APIs are needed for this design.

## 13. Antigravity instructions

Read all preceding project documents. Implement migrations in order on isolated test data. Generate typed repositories and validated request/response contracts; do not mass-assign request bodies. Use parameterized SQL and transactions, enforce application authorization, implement and test database invariants, and never expose backend credentials. Record schema changes and test evidence in PROGRESS.md. Do not claim production readiness until migration, concurrency, security, recovery and capacity gates pass. Never enable a paid plan without explicit approval.

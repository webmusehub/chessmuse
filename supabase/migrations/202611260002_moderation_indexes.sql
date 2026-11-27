begin;
set local search_path = chess_private, pg_catalog;

create table staff_roles (
  player_id uuid not null references profiles(id),
  role text not null check (role in ('moderator', 'admin')),
  granted_by uuid references profiles(id),
  granted_at timestamptz not null default now(),
  primary key (player_id, role)
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references profiles(id),
  target_id uuid not null references profiles(id),
  game_id uuid references games(id),
  category text not null check (category in ('suspected_cheating', 'harassment', 'abuse', 'other')),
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
  kind text not null check (kind in ('warning', 'online_suspension', 'account_ban')),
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

create index games_white_history on games(white_id, started_at desc, id desc);
create index games_black_history on games(black_id, started_at desc, id desc);
create index games_active on games(id) where status = 'active';
create index commands_age on game_commands(committed_at);
create index invites_creator on invitations(creator_id, created_at desc);
create index invites_expiry on invitations(expires_at) where status = 'open';
create index rating_leaderboard on ratings(category, rating desc, player_id) where games_played > 0;
create index rating_events_player on rating_events(player_id, category, created_at desc, game_id);
create index reports_queue on reports(status, created_at, id);
create index reports_reporter on reports(reporter_id, created_at desc);
create index sanctions_player on sanctions(player_id, starts_at desc) where revoked_at is null;
create index audit_target on moderation_audit(target_id, created_at desc);
commit;

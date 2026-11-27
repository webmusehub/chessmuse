begin;
create schema chess_private;
revoke all on schema chess_private from public, anon, authenticated;
set local search_path = chess_private, pg_catalog;

create type game_status as enum ('active', 'completed', 'aborted');
create type game_mode as enum ('public', 'private');
create type rating_category as enum ('bullet', 'blitz', 'rapid');
create type result_code as enum ('1-0', '0-1', '1/2-1/2', '*');
create type invite_status as enum ('open', 'consumed', 'cancelled', 'expired');
create type report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

create table profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 300),
  avatar_key text check (char_length(avatar_key) <= 120),
  status text not null default 'active' check (status in ('active', 'disabled', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (status <> 'deleted' or (auth_user_id is null and deleted_at is not null))
);

create table preferences (
  player_id uuid primary key references profiles(id),
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  board_theme text not null default 'walnut' check (board_theme in ('walnut', 'forest', 'slate', 'violet')),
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
  active_color char(1) check (active_color in ('w', 'b')),
  clock_anchor_at timestamptz,
  pending_draw_by uuid references profiles(id),
  result result_code,
  termination text check (termination in (
    'checkmate', 'resign', 'timeout', 'timeout_insufficient_mating_material',
    'stalemate', 'dead_position', 'draw_agreement', 'threefold_claim',
    'fifty_move_claim', 'fivefold', 'seventyfive_move', 'interrupted', 'cancelled'
  )),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  rematch_of uuid references games(id),
  check (white_id <> black_id),
  check (mode <> 'private' or not rated),
  check (pending_draw_by is null or pending_draw_by in (white_id, black_id)),
  check (
    (status = 'active' and result is null and termination is null and ended_at is null and active_color is not null and clock_anchor_at is not null)
    or (status = 'completed' and result in ('1-0', '0-1', '1/2-1/2') and termination is not null and termination not in ('interrupted', 'cancelled') and ended_at is not null and active_color is null and clock_anchor_at is null)
    or (status = 'aborted' and result = '*' and termination in ('interrupted', 'cancelled') and ended_at is not null and active_color is null and clock_anchor_at is null)
  ),
  check (ended_at is null or ended_at >= started_at),
  check (status = 'active' or pending_draw_by is null),
  check (char_length(initial_fen) between 1 and 200 and char_length(current_fen) between 1 and 200)
);

alter table games add constraint terminal_fields_required check (
  status = 'active' or (result is not null and termination is not null and ended_at is not null)
);

create table game_commands (
  game_id uuid not null references games(id),
  command_id uuid not null,
  actor_id uuid references profiles(id),
  command_type text not null check (command_type in (
    'move', 'resign', 'offer_draw', 'accept_draw', 'decline_draw', 'claim_draw', 'timeout', 'abort'
  )),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  expected_version bigint check (expected_version >= 0),
  outcome text not null check (outcome in ('accepted', 'rejected')),
  response jsonb not null check (jsonb_typeof(response) = 'object' and octet_length(response::text) <= 16384),
  committed_at timestamptz not null default now(),
  primary key (game_id, command_id)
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
  primary key (game_id, ply),
  unique (game_id, command_id),
  foreign key (game_id, command_id) references game_commands(game_id, command_id)
);

create table active_game_seats (
  player_id uuid primary key references profiles(id),
  game_id uuid not null references games(id),
  color char(1) not null check (color in ('w', 'b')),
  unique (game_id, color)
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
  check (
    (status = 'consumed' and redeemed_by is not null and redeemed_at is not null and game_id is not null)
    or (status <> 'consumed' and redeemed_by is null and redeemed_at is null and game_id is null)
  )
);

create table ratings (
  player_id uuid not null references profiles(id),
  category rating_category not null,
  rating integer not null default 1200 check (rating >= 0),
  games_played integer not null default 0 check (games_played >= 0),
  version bigint not null default 0 check (version >= 0),
  updated_at timestamptz not null default now(),
  primary key (player_id, category)
);

create table rating_events (
  game_id uuid not null references games(id),
  player_id uuid not null,
  category rating_category not null,
  rating_before integer not null check (rating_before >= 0),
  rating_after integer not null check (rating_after >= 0),
  delta integer generated always as (rating_after - rating_before) stored,
  opponent_rating_before integer not null check (opponent_rating_before >= 0),
  score numeric(2,1) not null check (score in (0, 0.5, 1)),
  k_factor integer not null check (k_factor > 0),
  algorithm_version text not null,
  created_at timestamptz not null default now(),
  primary key (game_id, player_id, category),
  foreign key (player_id, category) references ratings(player_id, category)
);
commit;

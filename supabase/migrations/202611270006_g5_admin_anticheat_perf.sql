begin;
set local search_path = chess_private, pg_catalog;

-- 1. Extend reports for G5 categories and moderator notes
alter table reports
  drop constraint if exists reports_category_check;

alter table reports
  add constraint reports_category_check
  check (category in (
    'suspected_cheating',
    'inappropriate_profile',
    'harassment',
    'rating_manipulation',
    'intentional_abandonment',
    'abuse',
    'other'
  ));

alter table reports
  add column if not exists moderator_notes text not null default ''
  check (char_length(moderator_notes) <= 2000);

-- 2. System settings (admin-managed runtime configuration)
create table if not exists system_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

insert into system_settings (key, value) values
  ('maintenance_mode', 'false'::jsonb),
  ('registration_enabled', 'true'::jsonb),
  ('max_active_games', '20'::jsonb),
  ('enabled_queues', '["rapid_10_0"]'::jsonb),
  ('ranked_enabled', 'false'::jsonb)
on conflict (key) do nothing;

-- 3. Fair-play indicators (evidence-only, never auto-ban)
create table if not exists fair_play_flags (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references profiles(id),
  game_id uuid references games(id),
  indicator text not null check (indicator in (
    'invalid_move_burst',
    'duplicate_command_abuse',
    'unauthorized_action',
    'rapid_abandonment',
    'rating_manipulation_pattern',
    'suspicious_streak'
  )),
  severity text not null default 'low' check (severity in ('low', 'medium', 'high')),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists fair_play_flags_status_idx
  on fair_play_flags(status, created_at desc);
create index if not exists fair_play_flags_player_idx
  on fair_play_flags(player_id, created_at desc);

-- 4. RLS & backend grants for new tables
alter table system_settings enable row level security;
drop policy if exists backend_access on system_settings;
create policy backend_access on system_settings
  for all to chess_backend using (true) with check (true);

alter table fair_play_flags enable row level security;
drop policy if exists backend_access on fair_play_flags;
create policy backend_access on fair_play_flags
  for all to chess_backend using (true) with check (true);

grant select, insert, update on chess_private.system_settings to chess_backend;
grant select, insert, update on chess_private.fair_play_flags to chess_backend;

-- 5. Single-RTT transactional game command commit function (reduces BEGIN+write+COMMIT to 1 RTT)
create or replace function chess_private.commit_game_command(
  p_game_id uuid,
  p_command_id uuid,
  p_actor_id uuid,
  p_command_type text,
  p_request_hash text,
  p_expected_version bigint,
  p_current_fen text,
  p_ply integer,
  p_version bigint,
  p_white_ms bigint,
  p_black_ms bigint,
  p_active_color char(1),
  p_clock_anchor_at timestamptz,
  p_pending_draw_by uuid,
  p_status chess_private.game_status,
  p_result chess_private.result_code,
  p_termination text,
  p_response jsonb,
  p_move_player_id uuid default null,
  p_move_uci text default null,
  p_move_san text default null,
  p_apply_ratings boolean default false,
  p_white_rating_before integer default null,
  p_white_rating_after integer default null,
  p_black_rating_before integer default null,
  p_black_rating_after integer default null,
  p_k_factor integer default 32,
  p_algorithm_version text default 'elo_k32_v1'
)
returns jsonb
language plpgsql
security invoker
set search_path = chess_private, pg_catalog
as $$
declare
  v_existing record;
  v_game record;
  v_ended_at timestamptz;
  v_white_score numeric(2,1);
  v_black_score numeric(2,1);
begin
  -- Idempotency check
  select actor_id, command_type, request_hash, response
  into v_existing
  from game_commands
  where game_id = p_game_id and command_id = p_command_id;

  if found then
    if v_existing.actor_id is distinct from p_actor_id
       or v_existing.command_type <> p_command_type
       or v_existing.request_hash <> p_request_hash then
      return jsonb_build_object(
        'ok', false,
        'commandId', p_command_id,
        'code', 'VALIDATION_ERROR',
        'message', 'Command ID reused with mismatched payload or actor.'
      );
    end if;
    return v_existing.response;
  end if;

  -- Lock game row and verify optimistic version
  select id, white_id, black_id, category, status, version
  into v_game
  from games
  where id = p_game_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'commandId', p_command_id,
      'code', 'NOT_AUTHORIZED',
      'message', 'Game not found or access denied.'
    );
  end if;

  if v_game.status <> 'active' then
    return jsonb_build_object(
      'ok', false,
      'commandId', p_command_id,
      'code', 'GAME_ENDED',
      'message', 'Game has already ended.'
    );
  end if;

  if p_expected_version is not null and v_game.version <> p_expected_version then
    return jsonb_build_object(
      'ok', false,
      'commandId', p_command_id,
      'code', 'STALE_VERSION',
      'message', 'Game state changed; please sync and retry.'
    );
  end if;

  v_ended_at := case when p_status <> 'active'::game_status then now() else null end;

  update games
  set current_fen = p_current_fen,
      ply = p_ply,
      version = p_version,
      white_ms = p_white_ms,
      black_ms = p_black_ms,
      active_color = p_active_color,
      clock_anchor_at = p_clock_anchor_at,
      pending_draw_by = p_pending_draw_by,
      status = p_status,
      result = p_result,
      termination = p_termination,
      ended_at = v_ended_at
  where id = p_game_id;

  if p_status <> 'active'::game_status then
    delete from active_game_seats where game_id = p_game_id;
  end if;

  insert into game_commands (
    game_id, command_id, actor_id, command_type, request_hash, expected_version, outcome, response
  ) values (
    p_game_id, p_command_id, p_actor_id, p_command_type, p_request_hash, p_expected_version, 'accepted', p_response
  );

  if p_move_uci is not null and p_move_san is not null and p_move_player_id is not null then
    insert into game_moves (
      game_id, ply, command_id, player_id, uci, san, fen_after, white_ms, black_ms
    ) values (
      p_game_id, p_ply, p_command_id, p_move_player_id, p_move_uci, p_move_san, p_current_fen, p_white_ms, p_black_ms
    );
  end if;

  if p_apply_ratings and p_status = 'completed'::game_status and p_result in ('1-0', '0-1', '1/2-1/2') then
    v_white_score := case when p_result = '1-0' then 1.0 when p_result = '1/2-1/2' then 0.5 else 0.0 end;
    v_black_score := case when p_result = '0-1' then 1.0 when p_result = '1/2-1/2' then 0.5 else 0.0 end;

    insert into ratings (player_id, category, rating, games_played, version)
    values
      (v_game.white_id, v_game.category, p_white_rating_after, 1, 1),
      (v_game.black_id, v_game.category, p_black_rating_after, 1, 1)
    on conflict (player_id, category) do update
    set rating = excluded.rating,
        games_played = ratings.games_played + 1,
        version = ratings.version + 1,
        updated_at = now();

    insert into rating_events (
      game_id, player_id, category, rating_before, rating_after, opponent_rating_before, score, k_factor, algorithm_version
    ) values
      (p_game_id, v_game.white_id, v_game.category, p_white_rating_before, p_white_rating_after, p_black_rating_before, v_white_score, p_k_factor, p_algorithm_version),
      (p_game_id, v_game.black_id, v_game.category, p_black_rating_before, p_black_rating_after, p_white_rating_before, v_black_score, p_k_factor, p_algorithm_version)
    on conflict (game_id, player_id, category) do nothing;
  end if;

  return p_response;
end;
$$;

revoke all on function chess_private.commit_game_command(
  uuid, uuid, uuid, text, text, bigint, text, integer, bigint, bigint, bigint, char, timestamptz, uuid,
  chess_private.game_status, chess_private.result_code, text, jsonb, uuid, text, text, boolean,
  integer, integer, integer, integer, integer, text
) from public, anon, authenticated;

grant execute on function chess_private.commit_game_command(
  uuid, uuid, uuid, text, text, bigint, text, integer, bigint, bigint, bigint, char, timestamptz, uuid,
  chess_private.game_status, chess_private.result_code, text, jsonb, uuid, text, text, boolean,
  integer, integer, integer, integer, integer, text
) to chess_backend;

commit;

begin;
set local search_path = chess_private, pg_catalog;

-- 1. Prevent modification or deletion of append-only records
create or replace function prevent_append_only_mutation()
returns trigger
language plpgsql
security invoker
set search_path = chess_private, pg_catalog
as $$
begin
  raise exception 'Table % is append-only and cannot be %d', tg_table_name, tg_op;
end;
$$;

create trigger game_moves_append_only
  before update or delete on game_moves
  for each row execute function prevent_append_only_mutation();

create trigger game_commands_append_only
  before update or delete on game_commands
  for each row execute function prevent_append_only_mutation();

create trigger rating_events_append_only
  before update or delete on rating_events
  for each row execute function prevent_append_only_mutation();

create trigger moderation_audit_append_only
  before update or delete on moderation_audit
  for each row execute function prevent_append_only_mutation();

-- 2. Enforce terminal game immutability & monotonic version progression
create or replace function enforce_game_transition_invariants()
returns trigger
language plpgsql
security invoker
set search_path = chess_private, pg_catalog
as $$
begin
  if old.status <> 'active' then
    raise exception 'Terminal game % (%) is immutable', old.id, old.status;
  end if;
  if new.version < old.version then
    raise exception 'Game version cannot decrease (% -> %)', old.version, new.version;
  end if;
  if new.ply < old.ply then
    raise exception 'Game ply cannot decrease (% -> %)', old.ply, new.ply;
  end if;
  return new;
end;
$$;

create trigger games_transition_guard
  before update on games
  for each row execute function enforce_game_transition_invariants();

-- 3. Enforce contiguous move ply & participant ownership
create or replace function enforce_move_invariants()
returns trigger
language plpgsql
security invoker
set search_path = chess_private, pg_catalog
as $$
declare
  g record;
  expected_ply integer;
begin
  select white_id, black_id, status into g from games where id = new.game_id;
  if not found then
    raise exception 'Referenced game % does not exist', new.game_id;
  end if;
  if g.status <> 'active' then
    raise exception 'Cannot append move to non-active game %', new.game_id;
  end if;
  if new.player_id <> g.white_id and new.player_id <> g.black_id then
    raise exception 'Player % is not a participant of game %', new.player_id, new.game_id;
  end if;
  select coalesce(max(ply), 0) + 1 into expected_ply from game_moves where game_id = new.game_id;
  if new.ply <> expected_ply then
    raise exception 'Non-contiguous ply: expected %, got %', expected_ply, new.ply;
  end if;
  return new;
end;
$$;

create trigger game_moves_invariant_guard
  before insert on game_moves
  for each row execute function enforce_move_invariants();

-- 4. Enforce active_game_seats match game participants and active status
create or replace function enforce_seat_invariants()
returns trigger
language plpgsql
security invoker
set search_path = chess_private, pg_catalog
as $$
declare
  g record;
begin
  select white_id, black_id, status into g from games where id = new.game_id;
  if not found or g.status <> 'active' then
    raise exception 'Seat requires an active game (%)', new.game_id;
  end if;
  if (new.color = 'w' and new.player_id <> g.white_id)
     or (new.color = 'b' and new.player_id <> g.black_id) then
    raise exception 'Seat player/color mismatch for game %', new.game_id;
  end if;
  return new;
end;
$$;

create trigger active_game_seats_invariant_guard
  before insert or update on active_game_seats
  for each row execute function enforce_seat_invariants();

commit;

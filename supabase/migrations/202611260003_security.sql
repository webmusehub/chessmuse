begin;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'chess_backend') then
    create role chess_backend nologin noinherit;
  end if;
end $$;

grant usage on schema chess_private to chess_backend;
revoke all on all tables in schema chess_private from public, anon, authenticated;
revoke all on all sequences in schema chess_private from public, anon, authenticated;
revoke execute on all functions in schema chess_private from public, anon, authenticated;

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'chess_private' loop
    execute format('alter table chess_private.%I enable row level security', t.tablename);
    execute format('drop policy if exists backend_access on chess_private.%I', t.tablename);
    execute format('create policy backend_access on chess_private.%I for all to chess_backend using (true) with check (true)', t.tablename);
  end loop;
end $$;

grant select on all tables in schema chess_private to chess_backend;
grant insert on
  chess_private.profiles,
  chess_private.preferences,
  chess_private.games,
  chess_private.game_commands,
  chess_private.game_moves,
  chess_private.active_game_seats,
  chess_private.invitations,
  chess_private.ratings,
  chess_private.rating_events,
  chess_private.reports,
  chess_private.sanctions,
  chess_private.moderation_audit
to chess_backend;

grant update on
  chess_private.profiles,
  chess_private.preferences,
  chess_private.games,
  chess_private.invitations,
  chess_private.ratings,
  chess_private.reports,
  chess_private.sanctions
to chess_backend;

grant delete on chess_private.active_game_seats to chess_backend;

alter default privileges in schema chess_private revoke execute on functions from public;
commit;

-- Verification assertions for ChessMuse RLS & database invariants (DATABASE_SCHEMA.md §10)
-- Execute against an isolated development PostgreSQL instance after applying migrations 0001-0004.

-- 1. Verify anon and authenticated roles have zero access to chess_private
select
  has_schema_privilege('anon', 'chess_private', 'USAGE') as anon_usage,
  has_schema_privilege('authenticated', 'chess_private', 'USAGE') as auth_usage,
  has_schema_privilege('chess_backend', 'chess_private', 'USAGE') as backend_usage;

-- 2. Verify all tables in chess_private have RLS enabled
select tablename, rowsecurity
from pg_tables
where schemaname = 'chess_private'
order by tablename;

-- 3. Verify triggers exist on games, game_moves, game_commands, rating_events, moderation_audit, active_game_seats
select event_object_table, trigger_name
from information_schema.triggers
where trigger_schema = 'chess_private'
order by event_object_table, trigger_name;

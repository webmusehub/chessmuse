begin;
set local search_path = chess_private, pg_catalog;

alter table invitations
  add column if not exists color_preference text not null default 'random'
  check (color_preference in ('white', 'black', 'random'));

commit;

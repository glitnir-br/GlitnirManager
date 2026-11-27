create table public.vip_package_deliveries (
  id uuid primary key,
  player_id uuid references public.players(id) on delete set null,
  steamid text not null,
  character_name text not null,
  server text not null check (server in ('server_1', 'server_2')),
  package_key text not null check (package_key in ('midgard', 'asgard', 'valhalla', 'ragnarok')),
  mount text,
  reference text not null check (length(reference) between 1 and 120),
  items jsonb not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  unique (server, steamid, reference)
);
alter table public.vip_package_deliveries enable row level security;
alter table public.player_item_deliveries add column vip_delivery_id uuid references public.vip_package_deliveries(id);
create unique index vip_delivery_item_unique on public.player_item_deliveries(vip_delivery_id, prefab) where vip_delivery_id is not null;
-- Preserve legacy defaults before adding the first explicit permission for a role.
insert into public.role_permissions (role_key, page_key, allowed)
select defaults.role_key, unnest(defaults.pages), true
from (values
  ('administrador', array['dashboard','servidores','rcon','rcon_testes','jogadores','player_item_deliveries','territorios','personagem','financeiro','administracao']),
  ('financeiro', array['dashboard','jogadores','financeiro']),
  ('visitante', array['dashboard','jogadores'])
) as defaults(role_key, pages)
where not exists (select 1 from public.role_permissions p where p.role_key = defaults.role_key);
insert into public.role_permissions (role_key, page_key, allowed)
select key, 'vip_deliveries', key in ('adm_principal', 'administrador') from public.roles
on conflict (role_key, page_key) do nothing;
delete from public.role_permissions where page_key = 'mods';
notify pgrst, 'reload schema';

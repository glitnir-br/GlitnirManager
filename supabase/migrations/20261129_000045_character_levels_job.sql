create table public.character_levels_job (
  id boolean primary key default true check (id),
  token uuid not null,
  status text not null check (status in ('running', 'completed', 'failed', 'cancelled')),
  done integer not null default 0,
  total integer not null default 0,
  rows jsonb not null default '[]'::jsonb,
  queue jsonb,
  entries jsonb not null default '[]'::jsonb,
  synced_at timestamptz,
  error text,
  updated_at timestamptz not null default now()
);
alter table public.character_levels_job enable row level security;
revoke all on public.character_levels_job from anon, authenticated;
grant all on public.character_levels_job to service_role;

create or replace function public.start_character_levels_job(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('character_levels_job'));
  if exists (select 1 from character_levels_job where status = 'running' and updated_at > now() - interval '6 minutes') then
    return false;
  end if;
  insert into character_levels_job(id, token, status) values (true, p_token, 'running')
  on conflict (id) do update set token = excluded.token, status = 'running', done = 0, total = 0, queue = null, entries = '[]'::jsonb, error = null, updated_at = now();
  return true;
end $$;
revoke all on function public.start_character_levels_job(uuid) from public, anon, authenticated;
grant execute on function public.start_character_levels_job(uuid) to service_role;
notify pgrst, 'reload schema';

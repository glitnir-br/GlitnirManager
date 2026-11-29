alter table public.vip_package_deliveries add column replacement_of uuid references public.vip_package_deliveries(id);
alter table public.vip_package_deliveries add column replacement_manual boolean not null default false;
create unique index vip_replacement_once on public.vip_package_deliveries(server,steamid) where replacement_of is not null or replacement_manual;
create unique index vip_replacement_source_once on public.vip_package_deliveries(replacement_of) where replacement_of is not null;

create function public.create_vip_replacement(p_id uuid,p_server text,p_player_id uuid,p_source uuid,p_package text,p_items jsonb,p_actor text)
returns uuid language plpgsql security definer set search_path=public as $$
declare player public.players%rowtype; original public.vip_package_deliveries%rowtype; existing public.vip_package_deliveries%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  select * into existing from public.vip_package_deliveries where id=p_id;
  if found then
    if existing.server is distinct from p_server or existing.player_id is distinct from p_player_id or existing.replacement_of is distinct from p_source or existing.package_key is distinct from p_package or (p_source is null and not existing.replacement_manual) then raise exception 'Operação pertence a outra reposição.'; end if;
    return p_id;
  end if;
  if p_server not in ('server_1','server_2') or p_package not in ('asgard','valhalla','ragnarok') or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 then raise exception 'Reposição inválida.'; end if;
  select * into player from public.players where id=p_player_id and server=p_server;
  if not found or player.steamid !~ '^[0-9]{10,25}$' then raise exception 'Jogador inválido.'; end if;
  if p_source is not null then
    select * into original from public.vip_package_deliveries where id=p_source and server=p_server and steamid=player.steamid and package_key=p_package and replacement_of is null and not replacement_manual;
    if not found then raise exception 'Entrega original inválida.'; end if;
    if not exists(select 1 from jsonb_array_elements(original.items) x where x->>'prefab' in ('PT_PackedPortal_portal_wood','PT_PackedShip_Karve')) then raise exception 'A entrega original não contém itens embalados.'; end if;
  end if;
  insert into public.vip_package_deliveries(id,player_id,steamid,character_name,server,package_key,reference,items,created_by,replacement_of,replacement_manual)
    values(p_id,player.id,player.steamid,coalesce(nullif(player.personagens[1],''),nullif(player.nick,''),player.steamid),p_server,p_package,p_id::text,p_items,p_actor,p_source,p_source is null);
  insert into public.security_logs(action,user_email,performed_by,details) values('vip_replacement_created',p_actor,p_actor,jsonb_build_object('id',p_id,'original',p_source,'manual',p_source is null,'server',p_server,'steamid',player.steamid,'package',p_package)::text);
  return p_id;
end $$;
revoke all on function public.create_vip_replacement(uuid,text,uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.create_vip_replacement(uuid,text,uuid,uuid,text,jsonb,text) to service_role;
notify pgrst,'reload schema';

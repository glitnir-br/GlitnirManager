alter table public.vip_package_deliveries drop constraint vip_package_deliveries_package_key_check;
alter table public.vip_package_deliveries add constraint vip_package_deliveries_package_key_check
  check (package_key in ('coins','midgard','asgard','valhalla','ragnarok'));
alter table public.vip_package_deliveries add column amount numeric(12,2);
alter table public.financas add column donation_delivery_id uuid unique references public.vip_package_deliveries(id) on delete restrict;

insert into public.role_permissions(role_key,page_key,allowed)
select role_key,'donation_deliveries',allowed from public.role_permissions where page_key='vip_deliveries'
on conflict(role_key,page_key) do nothing;
delete from public.role_permissions where page_key='vip_deliveries';

create function public.create_donation_delivery(p_id uuid,p_player_id uuid,p_server text,p_package_key text,p_mount text,p_gc_option text,p_items jsonb,p_actor text)
returns uuid language plpgsql security definer set search_path=public as $$
declare existing public.vip_package_deliveries%rowtype; player public.players%rowtype;
  price numeric; coins integer; label text; contents jsonb; row_option public.gc_tabelas%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  select * into existing from public.vip_package_deliveries where id=p_id;
  if found then
    if existing.player_id is distinct from p_player_id or existing.server is distinct from p_server or existing.package_key is distinct from p_package_key or existing.mount is distinct from nullif(p_mount,'') then
      raise exception 'Esta operação já pertence a outra doação.';
    end if;
    return p_id;
  end if;
  if p_server not in ('server_1','server_2') then raise exception 'Servidor inválido.'; end if;
  select * into player from public.players where id=p_player_id and server=p_server for share;
  if not found or player.steamid !~ '^[0-9]{10,25}$' then raise exception 'Jogador inválido.'; end if;
  if p_package_key='coins' then
    if nullif(p_mount,'') is not null then raise exception 'Doação normal não inclui montaria.'; end if;
    select * into row_option from public.gc_tabelas where id::text=p_gc_option and server='server_1' for share;
    if found then
      if row_option.reais <= 0 or row_option.gc < 1 or row_option.gc > 100000 or row_option.gc <> trunc(row_option.gc) then raise exception 'Opção de doação inválida.'; end if;
      price:=row_option.reais; coins:=row_option.gc::integer;
    elsif not exists(select 1 from public.gc_tabelas where server='server_1') then
      case p_gc_option
        when 'default_0' then price:=15; coins:=4;
        when 'default_1' then price:=35; coins:=10;
        when 'default_2' then price:=50; coins:=18;
        when 'default_3' then price:=100; coins:=40;
        when 'default_4' then price:=250; coins:=120;
        else raise exception 'Opção de doação inválida.';
      end case;
    else raise exception 'Opção de doação não encontrada. Atualize a tabela.';
    end if;
    label:='Doação de moedas';
    contents:=jsonb_build_array(jsonb_build_object('prefab','GlitnirCoin','name','Moedas Glitnir','quantity',coins));
  else
    case p_package_key
      when 'midgard' then price:=19.90; coins:=3;
      when 'asgard' then price:=39.90; coins:=6;
      when 'valhalla' then price:=59.90; coins:=10;
      when 'ragnarok' then price:=100; coins:=15;
      else raise exception 'Pacote VIP inválido.';
    end case;
    if p_package_key='ragnarok' then
      if p_mount is null or p_mount not in ('Ring_Glitnir_Boar','Ring_Glitnir_Fenris','Ring_Glitnir_Lox2') then raise exception 'Escolha uma montaria.'; end if;
    elsif nullif(p_mount,'') is not null then raise exception 'Este pacote não inclui montaria.';
    end if;
    if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Itens inválidos.'; end if;
    label:=upper(p_package_key); contents:=p_items;
  end if;
  insert into public.vip_package_deliveries(id,player_id,steamid,character_name,server,package_key,mount,reference,items,amount,created_by)
    values(p_id,player.id,player.steamid,coalesce(nullif(player.personagens[1],''),nullif(player.nick,''),player.steamid),p_server,p_package_key,nullif(p_mount,''),p_id::text,contents,price,p_actor);
  insert into public.financas(data,player_id,steamid,personagem,nick,server,valor,gc,nome,tipo,categoria,enviado_por,donation_delivery_id)
    select now(),player.id,player.steamid,b.character_name,b.character_name,p_server,price,coins::text,label,
      case when p_package_key='coins' then 'Entrada' else 'VIP' end,
      case when p_package_key='coins' then 'Doação' else 'VIP' end,p_actor,p_id
    from public.vip_package_deliveries b where b.id=p_id;
  insert into public.security_logs(action,user_email,performed_by,details)
    values('donation_created',p_actor,p_actor,jsonb_build_object('delivery_id',p_id,'package',p_package_key,'amount',price,'server',p_server)::text);
  return p_id;
end $$;
revoke all on function public.create_donation_delivery(uuid,uuid,text,text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.create_donation_delivery(uuid,uuid,text,text,text,text,jsonb,text) to service_role;

create function public.sync_donation_delivery(p_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare complete boolean;
begin
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  select not exists(
    select 1 from public.vip_package_deliveries b cross join lateral jsonb_array_elements(b.items) item
    where b.id=p_id and not exists(select 1 from public.player_item_deliveries d
      where d.vip_delivery_id=b.id and d.prefab=item->>'prefab' and d.quantity=(item->>'quantity')::integer
      and d.status in ('entregue','verificada_entregue'))
  ) and exists(select 1 from public.vip_package_deliveries where id=p_id) into complete;
  update public.financas set moeda_enviada=complete,
    moeda_enviada_at=case when complete then coalesce(moeda_enviada_at,now()) else null end
    where donation_delivery_id=p_id;
  return complete;
end $$;
revoke all on function public.sync_donation_delivery(uuid) from public,anon,authenticated;
grant execute on function public.sync_donation_delivery(uuid) to service_role;
create function public.donation_item_status_changed() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.vip_delivery_id is not null then perform public.sync_donation_delivery(new.vip_delivery_id); end if;
  return new;
end $$;
revoke all on function public.donation_item_status_changed() from public,anon,authenticated;
create trigger donation_item_status_changed after insert or update of status on public.player_item_deliveries
  for each row execute function public.donation_item_status_changed();
notify pgrst,'reload schema';

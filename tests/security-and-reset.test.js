import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { vipItems, replacementItems } from '../src/lib/vipPackages.js';
import { DEFAULT_DONATION_OPTIONS } from '../src/lib/donationOptions.js';

const migrations = [
  '20260929_000001_glitnir_schema.sql', '20260929_000002_authenticated_policies.sql',
  '20260929_000003_repair_crud_policies.sql', '20261012_000004_add_server_partition.sql',
  '20261012_000007_financas_player_delivery.sql', '20261012_000010_allow_optional_donation_server.sql',
  '20261012_000011_allow_global_expenses.sql', '20261012_000012_profile_preferences.sql',
  '20261012_000015_force_password_change.sql', '20261014_000017_server_files.sql',
  '20261014_000018_server_mod_manifests.sql', '20261014_000019_mod_creator.sql',
  '20261014_000020_mod_folder_identity.sql', '20261015_000004_roles_and_permissions.sql',
  '20261018_000021_vip_packages_and_deliveries.sql', '20261018_000024_player_item_deliveries.sql',
  '20261112_000028_safe_data_reset.sql', '20261112_000029_security_hardening.sql',
  '20261112_000030_safe_sync_deliveries.sql', '20261112_000031_mod_comparison.sql', '20261112_000032_mod_background_job.sql',
  '20261022_000028_optional_item_delivery_quality.sql', '20261127_000040_vip_deliveries.sql',
  '20261128_000041_remove_test_rcon.sql',
  '20261012_000005_player_whitelist_sync.sql', '20261128_000042_donation_deliveries.sql',
  '20261129_000044_vip_replacements.sql',
];

async function database() {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create role service_role;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('test.role',true),''),'authenticated') $$;
    grant usage on schema auth to authenticated, anon, service_role;
    grant execute on all functions in schema auth to authenticated, anon, service_role;`);
  for (const file of migrations) {
    if (file === '20261112_000031_mod_comparison.sql') await db.exec("insert into public.role_permissions(role_key,page_key,allowed) values ('administrador','dashboard',true)");
    const sql = (await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8')).replace('create extension if not exists pgcrypto;', '');
    try { await db.exec(sql); } catch (error) { throw new Error(`${file}: ${error.message}`, { cause: error }); }
  }
  await db.exec("select set_config('test.role', 'service_role', false)");
  await db.exec(`insert into public.user_profiles(email,role,status) values
    ('principal@example.test','adm_principal','ativo'), ('admin@example.test','administrador','ativo'),
    ('blocked@example.test','administrador','bloqueado'), ('finance@example.test','financeiro','ativo');`);
  await db.exec("select set_config('test.role', 'authenticated', false)");
  return db;
}
async function login(db, email) {
  await db.exec('reset role');
  await db.query("select set_config('test.jwt', $1, false)", [JSON.stringify({ email })]);
  await db.exec('set role authenticated');
}

test('perfis principais e usuários bloqueados são protegidos; acesso financeiro respeita permissões', async (t) => {
  const db = await database(); t.after(() => db.close());
  assert.equal((await db.query("select allowed from public.role_permissions where role_key='administrador' and page_key='donation_deliveries'")).rows[0].allowed, true);
  assert.equal((await db.query("select * from public.role_permissions where page_key='mods'")).rows.length, 0);
  assert.equal((await db.query("select * from public.role_permissions where page_key='rcon_testes'")).rows.length, 0);
  await login(db, 'admin@example.test');
  await assert.rejects(db.exec("update public.user_profiles set role='adm_principal' where email='admin@example.test'"));
  await assert.rejects(db.exec("insert into public.user_profiles(email,role,status) values ('new@example.test','adm_principal','ativo')"));
  await db.exec('reset role');
  await db.exec("insert into public.players(nick,steamid,server) values ('Teste','123','server_1')");
  await login(db, 'admin@example.test');
  assert.equal((await db.query("delete from public.players where nick='Teste' returning id")).rows.length, 0);
  await login(db, 'blocked@example.test');
  assert.equal((await db.query('select public.glitnir_is_admin() as allowed')).rows[0].allowed, false);
  assert.equal((await db.query('select count(*)::int as n from public.players')).rows[0].n, 0);
  await login(db, 'finance@example.test');
  assert.equal((await db.query('select public.glitnir_can_access_finance() as allowed')).rows[0].allowed, true);
  await db.exec('reset role');
  await db.exec("insert into public.role_permissions(role_key,page_key,allowed) values ('financeiro','financeiro',false) on conflict (role_key,page_key) do update set allowed=excluded.allowed");
  await login(db, 'finance@example.test');
  assert.equal((await db.query('select public.glitnir_can_access_finance() as allowed')).rows[0].allowed, false);
});

test('reset transacional respeita servidor, preserva VIP e reverte erros', async (t) => {
  const db = await database(); t.after(() => db.close());
  const f1 = '00000000-0000-0000-0000-000000000001'; const f2 = '00000000-0000-0000-0000-000000000002';
  const vip = '00000000-0000-0000-0000-000000000003';
  await db.query("insert into public.financas(id,server,valor) values ($1,'server_1',1),($2,'server_2',2)", [f1, f2]);
  await db.query("insert into public.vip_deliveries(id,operation_key,package_name,price,steamid,character_name,server,payment_date,created_by,financial_id) values ($1,gen_random_uuid(),'VIP',1,'1','jogador','server_1',now(),'test',$2)", [vip, f1]);
  await login(db, 'admin@example.test');
  await assert.rejects(db.query('select public.reset_system_data($1,$2)', ['server_1', JSON.stringify({ financas: [f1] })]));
  await login(db, 'principal@example.test');
  await assert.rejects(db.query('select public.reset_system_data($1,$2)', ['server_1', JSON.stringify({ financas: [f1, f2] })]));
  assert.equal((await db.query('select count(*)::int as n from public.financas')).rows[0].n, 2);
  const result = await db.query('select public.reset_system_data($1,$2) as result', ['server_1', JSON.stringify({ financas: [f1] })]);
  assert.equal(result.rows[0].result.total, 1);
  await db.exec('reset role');
  assert.equal((await db.query('select financial_id from public.vip_deliveries where id=$1', [vip])).rows[0].financial_id, null);
  assert.equal((await db.query('select count(*)::int as n from public.financas')).rows[0].n, 1);
});

test('substituição do inventário reverte em caso de erro', async (t) => {
  const db = await database(); t.after(() => db.close());
  await db.exec("insert into public.server_files(category,path,is_directory,size,servers) values ('plugins','antigo',false,1,array['server_1'])");
  await assert.rejects(db.query('select public.replace_server_file_inventory($1,$2)', ['plugins', JSON.stringify([{ path: null, is_directory: false, size: 1, servers: [] }])]));
  assert.equal((await db.query('select path from public.server_files')).rows[0].path, 'antigo');
});

test('doação e financeiro são atômicos, idempotentes e acompanham a entrega real', async (t) => {
  const db = await database(); t.after(() => db.close());
  const player = (await db.query("insert into public.players(nick,steamid,server) values('João','76561198000000001','server_1') returning id")).rows[0].id;
  const option = (await db.query("insert into public.gc_tabelas(reais,gc,server) values(27.50,9,'server_1') returning id")).rows[0].id;
  const create = (id, key, gcOption, items, mount = null) => db.query('select public.create_donation_delivery($1,$2,$3,$4,$5,$6,$7,$8) as id', [id, player, 'server_1', key, mount, gcOption, JSON.stringify(items), 'admin@example.test']);
  const normalId = '10000000-0000-0000-0000-000000000001';
  await create(normalId, 'coins', option, [{ prefab: 'Cheat', quantity: 999 }]);
  await create(normalId, 'coins', option, []);
  let rows = (await db.query('select * from public.financas where donation_delivery_id=$1', [normalId])).rows;
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].valor), 27.5);
  assert.equal(rows[0].gc, '9');
  assert.equal(rows[0].moeda_enviada, false);
  assert.deepEqual((await db.query('select items from public.vip_package_deliveries where id=$1',[normalId])).rows[0].items, [{ prefab: 'GlitnirCoin', name: 'Moedas Glitnir', quantity: 9 }]);
  const badId = '10000000-0000-0000-0000-000000000002';
  await assert.rejects(create(badId, 'coins', 'default_0', []));
  assert.equal((await db.query('select id from public.vip_package_deliveries where id=$1',[badId])).rows.length, 0);
  const vipId = '10000000-0000-0000-0000-000000000003';
  await create(vipId, 'midgard', null, vipItems('midgard'));
  assert.equal(Number((await db.query('select valor from public.financas where donation_delivery_id=$1',[vipId])).rows[0].valor),19.9);
  await db.exec('alter table public.financas add constraint test_reject_value check(valor<>59.90)');
  const rollbackId = '10000000-0000-0000-0000-000000000005';
  await assert.rejects(create(rollbackId, 'valhalla', null, vipItems('valhalla')));
  assert.equal((await db.query('select id from public.vip_package_deliveries where id=$1',[rollbackId])).rows.length,0);
  await db.exec('alter table public.financas drop constraint test_reject_value');
  for (const [key,price,mount] of [['asgard',39.9,null],['valhalla',59.9,null],['ragnarok',100,'Ring_Glitnir_Fenris']]) {
    const id=(await db.query('select gen_random_uuid() as id')).rows[0].id;
    await create(id,key,null,vipItems(key,mount),mount);
    assert.equal(Number((await db.query('select valor from public.financas where donation_delivery_id=$1',[id])).rows[0].valor),price);
  }
  const insert = `insert into public.player_item_deliveries(operation_key,vip_delivery_id,steamid,character_name,server,friendly_name,prefab,quantity,status,command,created_by)
    values(gen_random_uuid(),$1,'76561198000000001','João','server_1',$2,$2,$3,$4,'comando','admin') returning id`;
  const itemId = (await db.query(insert,[normalId,'GlitnirCoin',9,'resultado_incerto'])).rows[0].id;
  assert.equal((await db.query('select moeda_enviada from public.financas where donation_delivery_id=$1',[normalId])).rows[0].moeda_enviada,false);
  await db.query("update public.player_item_deliveries set status='verificada_entregue' where id=$1",[itemId]);
  assert.equal((await db.query('select moeda_enviada from public.financas where donation_delivery_id=$1',[normalId])).rows[0].moeda_enviada,true);
  const items=vipItems('midgard');
  for (const item of items.slice(0,-1)) await db.query(insert,[vipId,item.prefab,item.quantity,'entregue']);
  assert.equal((await db.query('select moeda_enviada from public.financas where donation_delivery_id=$1',[vipId])).rows[0].moeda_enviada,false);
  await db.query(insert,[vipId,'GlitnirCoin',3,'entregue']);
  assert.equal((await db.query('select moeda_enviada from public.financas where donation_delivery_id=$1',[vipId])).rows[0].moeda_enviada,true);
  await db.exec('delete from public.gc_tabelas');
  for (const option of DEFAULT_DONATION_OPTIONS) {
    const id=(await db.query('select gen_random_uuid() as id')).rows[0].id;
    await create(id,'coins',option.id,[]);
    const finance=(await db.query('select valor,gc from public.financas where donation_delivery_id=$1',[id])).rows[0];
    assert.equal(Number(finance.valor),option.reais);
    assert.equal(Number(finance.gc),option.gc);
  }
  await login(db,'admin@example.test');
  await assert.rejects(create('10000000-0000-0000-0000-000000000004','coins',option,[]), { code: '42501' });
});

test('somente um envio não conferido por jogador e prefab é permitido', async (t) => {
  const db = await database(); t.after(() => db.close());
  const insert = `insert into public.player_item_deliveries(operation_key,steamid,character_name,server,friendly_name,prefab,quantity,quality,status,command,created_by)
    values (gen_random_uuid(),'76561190000000000','jogador','server_1','Item','Teste',1,1,$1,'comando','test')`;
  await db.query(insert, ['em_processamento']);
  await assert.rejects(db.query(insert, ['em_processamento']), { code: '23505' });
  await db.exec("update public.player_item_deliveries set status='resultado_incerto'");
  await assert.rejects(db.query(insert, ['em_processamento']), { code: '23505' });
  await db.exec("update public.player_item_deliveries set status='verificada_nao_entregue'");
  await db.query(insert, ['em_processamento']);
  assert.equal((await db.query('select count(*)::int as n from public.player_item_deliveries')).rows[0].n, 2);
});

test('reposição antiga ou manual não cria lançamento financeiro e bloqueia duplicidade', async (t) => {
  const db = await database(); t.after(() => db.close());
  const player = (await db.query("insert into public.players(nick,steamid,server) values('Jogador','76561198000000001','server_1') returning id")).rows[0].id;
  const source = (await db.query("insert into public.vip_package_deliveries(id,player_id,steamid,character_name,server,package_key,reference,items,created_by) values(gen_random_uuid(),$1,'76561198000000001','Jogador','server_1','asgard','original','[{\"prefab\":\"PT_PackedPortal_portal_wood\",\"quantity\":1}]','admin') returning id", [player])).rows[0].id;
  const id = '20000000-0000-0000-0000-000000000001';
  const create = (operation, original, pack) => db.query('select public.create_vip_replacement($1,$2,$3,$4,$5,$6,$7)', [operation,'server_1',player,original,pack,JSON.stringify(replacementItems(pack)),'admin']);
  await create(id,source,'asgard');
  await create(id,source,'asgard');
  assert.equal((await db.query('select count(*)::int as n from public.financas')).rows[0].n,0);
  await assert.rejects(create('20000000-0000-0000-0000-000000000002',null,'asgard'), { code: '23505' });
  await login(db,'admin@example.test');
  await assert.rejects(create('20000000-0000-0000-0000-000000000003',source,'asgard'), { code: '42501' });
});

test('entregas VIP impedem referência e item duplicados e bloqueiam escrita direta do cliente', async (t) => {
  const db = await database(); t.after(() => db.close());
  const insert = `insert into public.vip_package_deliveries(id,steamid,character_name,server,package_key,reference,items,created_by)
    values(gen_random_uuid(),'76561190000000000','Jogador',$1,'midgard','pedido-1','[]'::jsonb,'admin') returning id`;
  const first = (await db.query(insert, ['server_1'])).rows[0].id;
  await assert.rejects(db.query(insert, ['server_1']), { code: '23505' });
  await db.query(insert, ['server_2']);
  const item = `insert into public.player_item_deliveries(operation_key,vip_delivery_id,steamid,character_name,server,friendly_name,prefab,quantity,status,command,created_by)
    values(gen_random_uuid(),$1,'76561190000000000','Jogador','server_1','Moedas','GlitnirCoin',3,'entregue','comando','admin')`;
  await db.query(item, [first]);
  await assert.rejects(db.query(item, [first]), { code: '23505' });
  await db.exec('grant select,insert on public.vip_package_deliveries to authenticated');
  await login(db, 'admin@example.test');
  assert.equal((await db.query('select * from public.vip_package_deliveries')).rows.length, 0);
  await assert.rejects(db.query(insert, ['server_1']), { code: '42501' });
});

test('sincronização de mods impede concorrência e só publica resultado completo', async (t) => {
  const db = await database(); t.after(() => db.close());
  const first = (await db.query("select public.mod_comparison_acquire('admin') as token")).rows[0].token;
  assert.ok(first);
  assert.equal((await db.query("select public.mod_comparison_acquire('outro') as token")).rows[0].token, null);
  assert.equal((await db.query('select public.mod_comparison_touch($1,$2) as ok', [first, 'outro'])).rows[0].ok, false);
  await assert.rejects(db.query('select public.mod_comparison_finish($1,$2,$3)', [first, 'outro', '[]']));
  assert.equal((await db.query('select count(*)::int as n from public.mod_comparison_snapshot')).rows[0].n, 0);
  await db.query('select public.mod_comparison_finish($1,$2,$3)', [first, 'admin', JSON.stringify([{ folder: 'Teste' }])]);
  assert.equal((await db.query('select synced_by from public.mod_comparison_snapshot')).rows[0].synced_by, 'admin');
  assert.ok((await db.query("select public.mod_comparison_acquire('outro') as token")).rows[0].token);
  await login(db, 'admin@example.test');
  await assert.rejects(db.query("select public.mod_comparison_acquire('admin')"), { code: '42501' });
});

test('cancelamento impede publicar snapshot de uma sincronização em segundo plano', async (t) => {
  const db = await database(); t.after(() => db.close());
  const token = (await db.query("select public.mod_comparison_acquire('admin') as token")).rows[0].token;
  await db.query("insert into public.mod_comparison_job(token,owner,status,stage) values ($1,'admin','cancelled','Cancelada')", [token]);
  await assert.rejects(db.query('select public.mod_comparison_finish_job($1,$2,$3)', [token, 'admin', '[]']));
  assert.equal((await db.query('select count(*)::int as n from public.mod_comparison_snapshot')).rows[0].n, 0);
  await db.exec("update public.mod_comparison_job set status='running'");
  await db.query('select public.mod_comparison_finish_job($1,$2,$3)', [token, 'admin', '[]']);
  assert.equal((await db.query('select status from public.mod_comparison_job')).rows[0].status, 'completed');
});

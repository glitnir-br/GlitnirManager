import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import handler from '../api/vip-deliveries.js';
import { vipItems, VIP_MOUNTS, replacementItems } from '../src/lib/vipPackages.js';
import itemCatalog from '../src/data/awakening-item-catalog.json' with { type: 'json' };
import { itemDisplayName } from '../src/lib/itemNames.js';

test('todos os itens VIP estão disponíveis no catálogo para envio individual com nome legível', () => {
  for (const mount of VIP_MOUNTS) {
    for (const item of vipItems('ragnarok', mount.prefab)) {
      assert.equal(itemCatalog[item.prefab]?.sendable, true, item.prefab);
      assert.ok(itemDisplayName(itemCatalog[item.prefab]));
    }
  }
});

test('pacotes completos têm quantidades finais e Ragnarok exige exatamente um anel válido', () => {
  for (const [key, length, coins] of [['midgard', 4, 3], ['asgard', 8, 6], ['valhalla', 12, 10], ['ragnarok', 13, 15]]) {
    const items = vipItems(key, key === 'ragnarok' ? VIP_MOUNTS[0].prefab : null);
    assert.equal(items.length, length);
    assert.equal(items.find((entry) => entry.prefab === 'GlitnirCoin').quantity, coins);
    assert.equal(new Set(items.map((entry) => entry.prefab)).size, length);
    assert.ok(items.every((entry) => entry.quantity > 0));
  }
  for (const mount of VIP_MOUNTS) assert.deepEqual(vipItems('ragnarok', mount.prefab).filter((entry) => entry.prefab.startsWith('Ring_')), [mount]);
  assert.throws(() => vipItems('ragnarok'));
  assert.throws(() => vipItems('ragnarok', VIP_MOUNTS.map((entry) => entry.prefab)));
  assert.throws(() => vipItems('midgard', VIP_MOUNTS[0].prefab));
  assert.throws(() => vipItems('toString'));
});

test('reposição contém somente os materiais aprovados, somando madeira nobre', () => {
  const asgard = Object.fromEntries(replacementItems('asgard').map((item) => [item.prefab, item.quantity]));
  assert.deepEqual(asgard, { FineWood: 20, GreydwarfEye: 10, SurtlingCore: 2 });
  for (const key of ['valhalla', 'ragnarok']) assert.deepEqual(Object.fromEntries(replacementItems(key).map((item) => [item.prefab, item.quantity])), { FineWood: 50, GreydwarfEye: 10, SurtlingCore: 2, DeerHide: 10, Resin: 20, BronzeNails: 80 });
  assert.throws(() => replacementItems('midgard'));
});

const batchId = '00000000-0000-0000-0000-000000000001';
const playerId = '00000000-0000-0000-0000-000000000002';
const batch = { id: batchId, player_id: playerId, steamid: '76561198000000001', character_name: 'Jogador', server: 'server_1', items: vipItems('midgard') };
const savedFetch = globalThis.fetch;
let previous; let permission; let inserted; let updates; let duplicate;
test.beforeEach(() => {
  previous = null; permission = true; inserted = null; updates = []; duplicate = false;
  process.env.SUPABASE_URL = 'https://supabase.example.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input); const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.includes('/auth/v1/user')) return Response.json({ id: playerId, email: 'admin@example.test' });
    if (url.includes('/user_profiles')) return Response.json([{ role: 'administrador', status: 'ativo' }]);
    if (url.includes('/role_permissions')) return Response.json([{ page_key: 'donation_deliveries', allowed: permission }]);
    if (url.includes('/rpc/create_donation_delivery')) { inserted = body; return Response.json(batchId); }
    if (url.includes('/gc_tabelas')) return Response.json([{ id: playerId, reais: 25, gc: 8, ordem: 0 }]);
    if (url.includes('/players')) return Response.json([{ id: playerId, steamid: batch.steamid, nick: 'Jogador' }]);
    if (url.includes('/vip_package_deliveries')) {
      if (method === 'POST') { inserted = body; return duplicate ? Response.json({ code: '23505' }, { status: 409 }) : Response.json(body); }
      return url.includes('select=*&') ? Response.json([batch]) : Response.json({ ...batch, deliveries: [] });
    }
    if (url.includes('/player_item_deliveries')) {
      if (method === 'GET') return Response.json(previous ? [previous] : []);
      if (method === 'POST') { inserted = body; return duplicate ? Response.json({ code: '23505' }, { status: 409 }) : Response.json({ id: playerId, ...body }); }
      updates.push({ body, url });
      return Response.json({ id: playerId, ...body });
    }
    throw new Error(`Requisição inesperada: ${method} ${url}`);
  };
});
test.afterEach(() => { globalThis.fetch = savedFetch; });
async function request(body) {
  const res = { status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
  await handler({ method: 'POST', headers: { authorization: 'Bearer test' }, body: { action: 'send', server: 'server_1', batchId, prefab: 'GlitnirCoin', ...body } }, res);
  return res;
}
test('API aplica permissão específica e valida montaria antes de registrar', async () => {
  permission = false;
  assert.equal((await request({})).statusCode, 403);
  permission = true;
  assert.equal((await request({ action: 'create', playerId, operationKey: batchId, packageKey: 'ragnarok', reference: 'pedido-1' })).statusCode, 400);
  assert.equal(inserted, null);
});
test('registro usa operação idempotente e ignora itens e valores enviados pelo cliente', async () => {
  const body = { action: 'create', playerId, operationKey: batchId, packageKey: 'asgard', items: [{ prefab: 'Cheat', quantity: 999 }] };
  assert.equal((await request(body)).statusCode, 200);
  assert.deepEqual(inserted.p_items, vipItems('asgard'));
  assert.equal(inserted.p_id, batchId);
  assert.equal(inserted.p_package_key, 'asgard');
  assert.equal((await request(body)).statusCode, 200);
});

test('doações normais passam só a opção da tabela para registro e mostram opções existentes', async () => {
  assert.equal((await request({ action: 'options' })).body.options[0].gc, 8);
  assert.equal((await request({ action: 'create', playerId, operationKey: batchId, packageKey: 'coins', gcOption: playerId, quantity: 999, valor: 1 })).statusCode, 200);
  assert.equal(inserted.p_gc_option, playerId);
  assert.deepEqual(inserted.p_items, []);
  assert.equal(inserted.valor, undefined);
});
test('itens entregues são idempotentes; resultados incertos e concorrência bloqueiam reenvio', async () => {
  previous = { id: playerId, status: 'entregue' };
  assert.equal((await request({})).statusCode, 200);
  assert.equal(inserted, null);
  for (const status of ['resultado_incerto', 'em_processamento']) {
    previous.status = status;
    assert.equal((await request({})).statusCode, 409);
    assert.equal(updates.length, 0);
  }
  previous = null; duplicate = true;
  assert.equal((await request({})).statusCode, 409);
  assert.equal((await request({ prefab: 'Cheat', quantity: 999 })).statusCode, 400);
});
test('envia comando mpmail pelo RCON com quantidade do pacote e registra o resultado', async (t) => {
  const commands = [];
  const server = net.createServer((socket) => socket.on('data', (buffer) => {
    const id = buffer.readInt32LE(4);
    const payload = buffer.subarray(12, buffer.length - 2).toString();
    if (id === 2) commands.push(payload);
    const text = Buffer.from(id === 2 ? (payload.startsWith('whisper ') ? 'Player not found' : 'Mail sent successfully') : '');
    const reply = Buffer.alloc(14 + text.length);
    reply.writeInt32LE(10 + text.length, 0); reply.writeInt32LE(id, 4); reply.writeInt32LE(id === 1 ? 2 : 0, 8); text.copy(reply, 12);
    socket.write(reply);
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  process.env.RCON_SERVER_1_HOST = '127.0.0.1'; process.env.RCON_SERVER_1_PORT = String(server.address().port); process.env.RCON_SERVER_1_PASSWORD = 'test';
  const result = await request({ quantity: 999, steamid: '99999999999' });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(commands, [
    `consoleCommand mpmail send ${batch.steamid} GlitnirCoin 3`,
    `whisper ${batch.steamid} Você recebeu sua recompensa de doação! Obrigado por apoiar o Glitnir Awakening. Aproveite sua aventura!`,
  ]);
  assert.equal(inserted.vip_delivery_id, batchId);
  assert.equal(inserted.quality, null);
  assert.equal(updates[0].body.status, 'entregue');
});

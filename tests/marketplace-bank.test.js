import test from 'node:test';
import assert from 'node:assert/strict';
import { readMarketplaceBank } from '../server/marketplace-bank.js';
import { runCharacterLevelsJob } from '../server/character-levels-job.js';

function document(fields) {
  const chunks = [];
  for (const [key, value] of Object.entries(fields)) {
    const name = Buffer.from(`${key}\0`);
    if (typeof value === 'number') { const bytes = Buffer.alloc(4); bytes.writeInt32LE(value); chunks.push(Buffer.from([0x10]), name, bytes); }
    else { const bytes = Buffer.from(`${value}\0`); const size = Buffer.alloc(4); size.writeInt32LE(bytes.length); chunks.push(Buffer.from([2]), name, size, bytes); }
  }
  const body = Buffer.concat([...chunks, Buffer.from([0])]); const size = Buffer.alloc(4); size.writeInt32LE(body.length + 4); return Buffer.concat([size, body]);
}
function fixture() {
  const db = Buffer.alloc(8192 * 3); db[4] = 1; db.write('** This is a LiteDB file **', 32); db[59] = 8; db.writeUInt32LE(2, 64); document({ Bank: 1 }).copy(db, 192);
  db.writeUInt32LE(1, 8192); db[8192 + 4] = 2;
  const base = 8192 * 2; db.writeUInt32LE(2, base); db[base + 4] = 4; db.writeUInt32LE(1, base + 19); db[base + 23] = 2; db[base + 30] = 1;
  let offset = 32;
  for (const [index, prefab, amount] of [[0, 1554778960, 25], [1, 94575308, 7]]) {
    const doc = document({ _id: index + 1, Owner: '76561197995860828', Prefab: prefab, Amount: amount });
    const block = Buffer.concat([Buffer.from([0, 255, 255, 255, 255, 255]), doc]); block.copy(db, base + offset);
    db.writeUInt16LE(block.length, base + 8192 - (index + 1) * 4); db.writeUInt16LE(offset, base + 8192 - (index + 1) * 4 + 2); offset += block.length;
  }
  return db;
}
test('reads both currencies from LiteDB pages and rejects unsupported files', () => {
  const db = fixture(); const original = Buffer.from(db);
  const result = readMarketplaceBank(db).get('76561197995860828');
  assert.equal(result.coins, 25); assert.equal(result.glitnirCoin, 7); assert.deepEqual(db, original);
  assert.throws(() => readMarketplaceBank(db.subarray(0, 8200)), /inválido|incompleto/);
  db[59] = 7; assert.throws(() => readMarketplaceBank(db), /formato/);
});
test('balances are shared by Steam ID across servers and failure stays unknown', async () => {
  const characters = ['server_1', 'server_2'].map((server) => ({ name: 'x.fch', server, steamId: '76561197995860828', characterName: 'X' }));
  let output;
  const run = (readBalances) => runCharacterLevelsJob({ list: async () => characters, read: async () => null, parse: () => ({ name: 'X', customData: {} }), save: async (changes) => { if (changes.status === 'completed') output = changes; }, readBalances });
  await run(async () => readMarketplaceBank(fixture()));
  assert.deepEqual(output.rows.map((row) => [row.coins, row.glitnirCoin]), [[25, 7], [25, 7]]);
  await run(async () => { throw new Error('Indisponível'); });
  assert.match(output.error, /Saldos indisponíveis/); assert.equal(output.rows[0].coins, null);
});

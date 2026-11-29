import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { excludeServerAdmins, parseAdminSteamIds, runCharacterLevelsJob } from '../server/character-levels-job.js';
import { parseFch } from '../src/lib/fchParser.js';

const character = (name) => ({ name: `${name}.fch`, characterName: name, server: 'server_1', steamId: '76561198012345678' });
const parse = (name) => ({ name, customData: { 'pt.level': '82', 'pt.craft.level': '17' } });

test('excludes all characters belonging to admins on their respective server', () => {
  const ids = parseAdminSteamIds('# 76561198000000000\n76561198012345678 # admin\n// 76561198000000001\n');
  assert.deepEqual([...ids], ['76561198012345678']);
  const files = [character('A'), character('B'), { ...character('C'), server: 'server_2' }, { ...character('D'), steamId: '' }];
  assert.deepEqual(excludeServerAdmins(files, { server_1: ids, server_2: new Set() }), files.slice(2));
});

test('server job reads current characters and publishes a complete snapshot independently of the page', async () => {
  let state = {};
  const reads = [];
  await runCharacterLevelsJob({
    list: async () => [character('A'), { ...character('backup'), backup: true }, character('B')],
    read: async (item) => { reads.push(item.characterName); if (item.characterName === 'B') throw new Error('Arquivo inválido'); return 'A'; },
    parse, save: async (changes) => { state = { ...state, ...changes }; },
  });
  assert.deepEqual(reads, ['A', 'B']);
  assert.equal(state.status, 'completed');
  assert.equal(state.done, 2);
  assert.equal(state.rows[0].level, 82);
  assert.equal(state.rows[0].craftLevel, 17);
  assert.equal(state.rows[1].error, 'Arquivo inválido');
  assert.deepEqual(state.entries, []);
  assert.equal(typeof parseFch, 'function'); // The same parser must also load in Node, without Vite aliases.
});

test('cancellation during a file read prevents publishing and reading the next character', async () => {
  let cancelled = false;
  const changes = [];
  const reads = [];
  await assert.rejects(runCharacterLevelsJob({
    list: async () => [character('A'), character('B')],
    read: async (item) => { reads.push(item.characterName); cancelled = true; return 'A'; },
    parse,
    save: async (change) => { if (cancelled) throw new Error('Cancelada'); changes.push(change); },
  }), /Cancelada/);
  assert.deepEqual(reads, ['A']);
  assert.ok(changes.every((change) => change.status !== 'completed'));
});

test('a long job hands off persisted work and the next server batch resumes without rereading files', async () => {
  let state = {};
  let time = 0;
  let handedOff = false;
  await runCharacterLevelsJob({
    list: async () => [character('A'), character('B')],
    read: async () => { time = 181_000; return 'A'; }, parse,
    save: async (change) => { state = { ...state, ...change }; }, now: () => time,
    continueJob: async () => { handedOff = true; },
  });
  assert.equal(handedOff, true);
  assert.equal(state.done, 1);
  const reads = [];
  await runCharacterLevelsJob({
    job: state, list: async () => assert.fail('Should use saved queue'),
    read: async (item) => { reads.push(item.characterName); return 'B'; }, parse,
    save: async (change) => { state = { ...state, ...change }; },
  });
  assert.deepEqual(reads, ['B']);
  assert.equal(state.status, 'completed');
  assert.equal(state.rows.length, 2);
});

test('listing failure preserves the previous snapshot', async () => {
  let state = { rows: [{ characterName: 'Last snapshot' }] };
  await runCharacterLevelsJob({ list: async () => { throw new Error('Servidor indisponível'); }, save: async (change) => { state = { ...state, ...change }; } });
  assert.equal(state.status, 'failed');
  assert.equal(state.rows[0].characterName, 'Last snapshot');
});

test('database job prevents duplicate starts and revoked workers cannot publish after cancellation', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role;');
    await db.exec(await readFile(new URL('../supabase/migrations/20261129_000045_character_levels_job.sql', import.meta.url), 'utf8'));
    const token = '11111111-1111-4111-8111-111111111111';
    const next = '22222222-2222-4222-8222-222222222222';
    assert.equal((await db.query('select start_character_levels_job($1) as acquired', [token])).rows[0].acquired, true);
    assert.equal((await db.query('select start_character_levels_job($1) as acquired', [next])).rows[0].acquired, false);
    await db.query("update character_levels_job set rows = '[{\"characterName\":\"Previous\"}]', status = 'cancelled', token = $1", [next]);
    assert.equal((await db.query("update character_levels_job set status = 'completed', rows = '[]' where token = $1 and status = 'running' returning id", [token])).rows.length, 0);
    assert.equal((await db.query('select rows from character_levels_job')).rows[0].rows[0].characterName, 'Previous');
    assert.equal((await db.query('select start_character_levels_job($1) as acquired', [next])).rows[0].acquired, true);
    await db.exec("set role authenticated;");
    await assert.rejects(db.query('select * from character_levels_job'), /permission denied/);
    await assert.rejects(db.query('select start_character_levels_job($1)', [token]), /permission denied/);
  } finally { await db.close(); }
});

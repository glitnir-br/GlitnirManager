import test from 'node:test';
import assert from 'node:assert/strict';
import { readPovLevels, currentCharacters } from '../src/lib/povLevels.js';

test('reads the two independent PoV levels without substituting missing values', () => {
  assert.deepEqual(readPovLevels({ 'pt.level': '82', 'pt.craft.level': '17' }), { level: 82, craftLevel: 17 });
  assert.deepEqual(readPovLevels(), { level: null, craftLevel: null });
  assert.deepEqual(readPovLevels({ 'pt.level': '0', 'pt.craft.level': '12junk' }), { level: 0, craftLevel: null });
  for (const raw of ['-1', 'Infinity', '2.5', '', '9007199254740992']) {
    assert.equal(readPovLevels({ 'pt.level': raw }).level, null);
  }
});

test('keeps current characters from both servers and excludes backups', () => {
  const files = [
    { name: 'Steam_123_Hero.fch', server: 'server_1', backup: false },
    { name: 'Steam_123_Hero.fch', server: 'server_2', backup: false },
    { name: 'Steam_123_Hero_backup_auto-20261129-120000.fch', backup: true },
    { name: 'Hero_backup.fch' },
    { name: 'Hero.fch.old' },
  ];
  assert.deepEqual(currentCharacters(files), files.slice(0, 2));
});

test('calculates craft level from the balanced PoV progression saved in the example character', () => {
  assert.equal(readPovLevels({ 'pt.craft.balance.v2': '1', 'pt.craft.total.v2': '1046.4743729799952' }).craftLevel, 5);
  assert.equal(readPovLevels({ 'pt.craft.balance.v2': '1', 'pt.craft.total.v2': '0' }).craftLevel, 1);
  assert.equal(readPovLevels({ 'pt.craft.balance.v2': '1', 'pt.craft.total.v2': 'invalid' }).craftLevel, null);
});

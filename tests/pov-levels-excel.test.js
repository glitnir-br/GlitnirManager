import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { povLevelsWorkbook } from '../src/lib/povLevelsExcel.js';

test('Excel preserves Steam IDs, numeric levels, missing data and safe nicknames', () => {
  const files = unzipSync(povLevelsWorkbook([
    { characterName: '=1+1<&', steamId: '76561198012345678', level: 82, craftLevel: 0 },
    { characterName: 'João', steamId: '', level: null, craftLevel: null },
  ]));
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /Nick do personagem/);
  assert.match(sheet, /Nível de ofício/);
  assert.match(sheet, /<c r="A2"><v>1<\/v><\/c>/);
  assert.match(sheet, /<c r="A3"><v>2<\/v><\/c>/);
  assert.match(sheet, /<c r="C2" t="inlineStr"><is><t xml:space="preserve">76561198012345678<\/t>/);
  assert.match(sheet, /<c r="E2"><v>82<\/v><\/c>/);
  assert.match(sheet, /<c r="F2"><v>0<\/v><\/c>/);
  assert.match(sheet, /=1\+1&lt;&amp;/);
  assert.match(sheet, /Não informado/);
  assert.match(sheet, /autoFilter ref="A1:F3"/);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.equal(Object.keys(files).length, 5);
});

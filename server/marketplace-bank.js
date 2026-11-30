// LiteDB v5 (file format 8): header BSON collection map, 8192-byte pages,
// data-page footer slots and BSON documents. Reads only the Bank collection.
const PAGE = 8192;
const COINS = 1554778960;
const GLITNIR = 94575308;

function bson(buffer, start, end) {
  if (start + 5 > end) throw new Error('Documento LiteDB truncado.');
  const length = buffer.readInt32LE(start);
  if (length < 5 || start + length > end || buffer[start + length - 1] !== 0) throw new Error('Documento LiteDB inválido.');
  const limit = start + length - 1; let pos = start + 4; const result = {};
  while (pos < limit) {
    const type = buffer[pos++]; const stop = buffer.indexOf(0, pos);
    if (stop < pos || stop >= limit) throw new Error('Campo LiteDB inválido.');
    const key = buffer.toString('utf8', pos, stop); pos = stop + 1;
    let value;
    if (type === 0x10) { if (pos + 4 > limit) throw new Error('Número truncado.'); value = buffer.readInt32LE(pos); pos += 4; }
    else if (type === 0x02) { if (pos + 4 > limit) throw new Error('Texto truncado.'); const size = buffer.readInt32LE(pos); pos += 4; if (size < 1 || pos + size > limit || buffer[pos + size - 1] !== 0) throw new Error('Texto inválido.'); value = buffer.toString('utf8', pos, pos + size - 1); pos += size; }
    else throw new Error(`Tipo BSON não suportado na coleção Bank: ${type}.`);
    result[key] = value;
  }
  if (pos !== limit) throw new Error('Documento LiteDB inválido.');
  return result;
}

export function readMarketplaceBank(input) {
  const bytes = Buffer.from(input);
  if (bytes.length < PAGE || bytes.length % PAGE || bytes.toString('ascii', 32, 59) !== '** This is a LiteDB file **' || bytes[59] !== 8 || bytes[4] !== 1 || bytes[191] !== 0) throw new Error('Arquivo LiteDB inválido ou formato não suportado.');
  const pageCount = bytes.length / PAGE;
  if (bytes.readUInt32LE(64) >= pageCount) throw new Error('Arquivo LiteDB incompleto.');
  const bankId = bson(bytes, 192, PAGE - 32).Bank;
  if (bankId === undefined) throw new Error('Coleção Bank não encontrada no banco do marketplace.');
  if (!Number.isInteger(bankId) || bankId < 1 || bankId >= pageCount || bytes[bankId * PAGE + 4] !== 2) throw new Error('Coleção Bank inválida.');
  const balances = new Map();
  for (let page = 1; page < pageCount; page += 1) {
    const base = page * PAGE;
    if (bytes[base + 4] !== 4 || bytes.readUInt32LE(base + 19) !== bankId) continue;
    if (bytes.readUInt32LE(base) !== page) throw new Error('Página LiteDB inválida.');
    const count = bytes[base + 23]; const highest = bytes[base + 30]; let seen = 0;
    if (highest === 255 && count === 0) continue;
    if (highest === 255) throw new Error('Índice LiteDB inválido.');
    for (let index = 0; index <= highest; index += 1) {
      const slot = base + PAGE - (index + 1) * 4;
      const size = bytes.readUInt16LE(slot); const offset = bytes.readUInt16LE(slot + 2);
      if (!size && !offset) continue;
      seen += 1;
      if (size < 6 || offset < 32 || offset + size > PAGE - (highest + 1) * 4) throw new Error('Bloco LiteDB inválido.');
      const start = base + offset;
      if (bytes[start] !== 0 || bytes.readUInt32LE(start + 1) !== 0xffffffff || bytes[start + 5] !== 0xff) throw new Error('Documento Bank fragmentado não suportado.');
      const doc = bson(bytes, start + 6, start + size);
      if (typeof doc.Owner !== 'string' || !Number.isInteger(doc.Prefab) || !Number.isInteger(doc.Amount) || doc.Amount < 0) throw new Error('Registro Bank inválido.');
      if (doc.Prefab !== COINS && doc.Prefab !== GLITNIR) continue;
      const id = doc.Owner.trim();
      if (!/^\d{15,20}$/.test(id)) throw new Error('Identificador de conta do banco não reconhecido.');
      const current = balances.get(id) || { coins: 0, glitnirCoin: 0 };
      const field = doc.Prefab === COINS ? 'coins' : 'glitnirCoin';
      if (current[`${field}Seen`]) throw new Error('Saldo duplicado na coleção Bank.');
      current[field] = doc.Amount; current[`${field}Seen`] = true; balances.set(id, current);
    }
    if (seen !== count) throw new Error('Página Bank incompleta.');
  }
  return balances;
}

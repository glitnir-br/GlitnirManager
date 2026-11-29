// Persisted Player.m_customData keys from Path of Valheiman.
export function readPovLevels(customData = {}) {
  const level = (key) => {
    const raw = customData[key];
    if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  const craftTotal = customData['pt.craft.total.v2'];
  let craftLevel = level('pt.craft.level');
  if (customData['pt.craft.balance.v2'] === '1' && typeof craftTotal === 'string' && craftTotal.trim() && Number.isFinite(Number(craftTotal)) && Number(craftTotal) >= 0) {
    const total = Number(craftTotal);
    let low = 0; let high = 1062;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const cost = Math.round((243.424136333742 * mid + 0.9751 * mid * mid) * 10) / 10;
      if (cost <= total) low = mid; else high = mid - 1;
    }
    craftLevel = low + 1;
  }
  return { level: level('pt.level'), craftLevel };
}

export function currentCharacters(characters) {
  return characters.filter((character) => !character.backup && /\.fch$/i.test(character.name) && !/backup/i.test(character.name));
}

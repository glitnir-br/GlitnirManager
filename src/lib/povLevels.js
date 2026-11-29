// Persisted Player.m_customData keys from Path of Valheiman.
export function readPovLevels(customData = {}) {
  const level = (key) => {
    const raw = customData[key];
    if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  return { level: level('pt.level'), craftLevel: level('pt.craft.level') };
}

export function currentCharacters(characters) {
  return characters.filter((character) => !character.backup && /\.fch$/i.test(character.name) && !/backup/i.test(character.name));
}

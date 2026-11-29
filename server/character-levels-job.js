import { currentCharacters, readPovLevels } from '../src/lib/povLevels.js';

export function parseAdminSteamIds(content) {
  return new Set(String(content || '').split(/\r?\n/).map((line) => line.replace(/(?:#|\/\/).*$/, '').match(/\d{15,20}/)?.[0]).filter(Boolean));
}

export function excludeServerAdmins(characters, adminIdsByServer) {
  return characters.filter((character) => !character.steamId || !adminIdsByServer[character.server]?.has(character.steamId));
}

// The worker owns the whole operation; browser polling only observes persisted progress.
export async function runCharacterLevelsJob({ list, read, parse, save, continueJob, job = {}, now = Date.now }) {
  const started = now();
  try {
    const characters = job.queue || currentCharacters(await list());
    const rows = [...(job.entries || [])];
    await save({ queue: characters, entries: rows, total: characters.length, done: rows.length });
    for (const character of characters.slice(rows.length)) {
      if (now() - started > 180_000) {
        await continueJob();
        return;
      }
      // Check ownership/cancellation before requesting the next character file.
      await save({ done: rows.length });
      try {
        const parsed = parse(await read(character));
        rows.push({ ...character, characterName: parsed.name || character.characterName, ...readPovLevels(parsed.customData) });
      } catch (error) {
        rows.push({ ...character, level: null, craftLevel: null, error: error.message || 'Falha ao ler personagem.' });
      }
      await save({ done: rows.length, entries: [...rows] });
    }
    await save({ rows, status: 'completed', synced_at: new Date(now()).toISOString(), error: null, queue: null, entries: [] });
  } catch (error) {
    await save({ status: 'failed', error: error.message || 'Falha ao sincronizar personagens.' });
  }
}

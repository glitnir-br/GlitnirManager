import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { parseFch } from '../src/lib/fchParser.js';
import { excludeServerAdmins, parseAdminSteamIds, runCharacterLevelsJob } from '../server/character-levels-job.js';
import { readMarketplaceBank } from '../server/marketplace-bank.js';

const MAX_CHARACTER_SIZE = 8 * 1024 * 1024;
const ADMINLIST_PATH = '/.config/unity3d/IronGate/Valheim/adminlist.txt';
const MAX_ACTIVITY_FILES = 5;
const MAX_ACTIVITY_FILE_SIZE = 2 * 1024 * 1024;
const DEFAULT_ROOTS = [
  '/.config/unity3d/IronGate/Valheim/characters_local',
  '/.config/unity3d/IronGate/Valheim/characters',
  '/.config/unity3d/IronGate/Valheim/Characters',
  '/characters',
  '/CharacterFiles',
  '/BepInEx/config/ServerCharacters/characters',
  '/BepInEx/config/ServerCharacters/Characters',
];

function send(res, status, body) { res.status(status).json(body); }
function serverId(server) { return process.env[server === 'server_1' ? 'PTERODACTYL_SERVER_1_ID' : 'PTERODACTYL_SERVER_2_ID']; }
function validServer(server) { return server === 'server_1' || server === 'server_2'; }
function characterRoots() { return [...new Set([...(process.env.PTERODACTYL_CHARACTER_PATHS || '').split(',').map((path) => path.trim()).filter(Boolean), ...DEFAULT_ROOTS])]; }
function safePath(path) { return typeof path === 'string' && path.startsWith('/') && !path.includes('..') && !path.includes('\\'); }
function characterFile(path, file) {
  const backup = file.name.match(/_backup_(?:auto-)?(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.fch$/i);
  const baseName = file.name.replace(/\.fch$/i, '').replace(/_backup_(?:auto-)?\d{8}-\d{6}$/i, '');
  const identity = baseName.match(/^Steam_(\d+)_(.+)$/i);
  return { path, name: file.name, characterName: identity?.[2] || baseName, steamId: identity?.[1] || '', size: file.size || 0, backup: Boolean(backup), backupAt: backup ? `${backup[3]}/${backup[2]}/${backup[1]} ${backup[4]}:${backup[5]}:${backup[6]}` : null };
}

async function ptero(path, options = {}) {
  const base = process.env.PTERODACTYL_URL?.replace(/\/$/, '');
  const key = process.env.PTERODACTYL_API_KEY;
  if (!base || !key) throw new Error('Configuração do Pterodactyl incompleta.');
  let response;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (response.status !== 429 || attempt === 2) break;
    const retryAfter = Number(response.headers.get('retry-after'));
    await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 3000) : (attempt + 1) * 1200));
  }
  if (!response.ok) {
    const error = new Error(`Pterodactyl respondeu ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  if (options.binary) return response.arrayBuffer();
  if (options.text) return response.text();
  return response.json();
}

async function auth(req) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Configuração do Supabase incompleta.');
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) { const error = new Error('Autenticação necessária.'); error.status = 401; throw error; }
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data, error: userError } = await admin.auth.getUser(token);
  if (userError || !data.user?.email) { const error = new Error('Sessão inválida.'); error.status = 401; throw error; }
  const { data: profile } = await admin.from('user_profiles').select('role,status').eq('email', data.user.email).maybeSingle();
  if (!profile || !['ativo', 'aprovado'].includes(profile.status)) { const error = new Error('Usuário sem acesso ativo.'); error.status = 403; throw error; }
  const { data: permissions, error: permissionError } = await admin.from('role_permissions').select('page_key,allowed').eq('role_key', profile.role);
  if (permissionError) throw permissionError;
  const allowed = profile.role === 'adm_principal' || (permissions?.length ? permissions.some((item) => item.page_key === 'personagem' && item.allowed) : profile.role === 'administrador');
  if (!allowed) { const error = new Error('Seu cargo não possui permissão para acessar Personagem.'); error.status = 403; throw error; }
  return admin;
}

async function charactersIn(server) {
  const results = [];
  for (const root of characterRoots()) {
    try {
      const listing = await ptero(`/api/client/servers/${serverId(server)}/files/list?directory=${encodeURIComponent(root)}`);
      for (const entry of listing.data || []) {
        const file = entry.attributes || entry;
        if (file.is_file !== false && /\.fch$/i.test(file.name || '')) results.push(characterFile(`${root}/${file.name}`, file));
      }
      if (results.length) return results;
    } catch (error) { if (![400, 404, 500].includes(error.status)) throw error; }
  }
  return results;
}

async function activityFilesIn(server, steamid) {
  const directory = `/BepInEx/config/AzuAntiCheat/PlayerActivity/${steamid}`;
  let listing;
  try { listing = await ptero(`/api/client/servers/${serverId(server)}/files/list?directory=${encodeURIComponent(directory)}`); } catch (error) { if (error.status === 404) return []; throw error; }
  return (listing.data || []).map((entry) => entry.attributes || entry)
    .filter((entry) => entry.is_file !== false && /\.(?:log|txt|csv|json)$/i.test(entry.name || '') && Number(entry.size || 0) <= MAX_ACTIVITY_FILE_SIZE)
    .sort((a, b) => String(b.name).localeCompare(String(a.name)))
    .slice(0, MAX_ACTIVITY_FILES)
    .map((entry) => ({ path: `${directory}/${entry.name}`, modifiedAt: entry.modified_at || null }));
}

function matchingActivityLines(content, steamid, name) {
  const terms = [String(steamid || ''), String(name || '').trim()].filter(Boolean).map((term) => term.toLowerCase());
  return content.split(/\r?\n/).filter((line) => { const value = line.toLowerCase(); return terms.some((term) => value.includes(term)); }).map(parseActivityLine);
}

function parseActivityLine(line) {
  const [, time = '', type = 'EVENT'] = line.match(/^\[([^\]]+)\]\s+\[([^\]]+)\]/) || [];
  const fields = {};
  for (const match of line.matchAll(/(\w+)=("[^"]*"|[^\s]+)/g)) fields[match[1]] = match[2].replace(/^"|"$/g, '');
  return { line, time, type, fields };
}

async function activityFor(server, steamid, name) {
  const files = await activityFilesIn(server, steamid);
  const records = await mapConcurrent(files, 1, async (file) => {
    const content = await ptero(`/api/client/servers/${serverId(server)}/files/contents?file=${encodeURIComponent(file.path)}`, { text: true });
    return matchingActivityLines(content, steamid, name).map((event) => ({ server, path: file.path, modifiedAt: file.modifiedAt, ...event }));
  });
  return records.flat();
}

async function mapConcurrent(values, limit, callback) {
  const result = new Array(values.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) { const index = next; next += 1; result[index] = await callback(values[index]); }
  }));
  return result;
}

function activityMoment(event) { return `${event.path.split('/').pop()?.replace(/\.[^.]+$/, '') || ''} ${event.time.replace(' UTC', '')}`; }
function ranked(events, type, field) {
  const counts = {};
  for (const event of events) if (event.type === type && event.fields[field]) counts[event.fields[field]] = (counts[event.fields[field]] || 0) + Number(event.fields.stack || 1);
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, count]) => ({ name, count }));
}
function summarizeActivity(events) {
  const ordered = [...events].sort((a, b) => activityMoment(a).localeCompare(activityMoment(b)));
  const eventCounts = ordered.reduce((counts, event) => ({ ...counts, [event.type]: (counts[event.type] || 0) + 1 }), {});
  const sessions = []; let connected = null;
  for (const event of ordered) {
    if (event.type === 'CONNECTED') connected = event;
    if (event.type === 'DISCONNECTED') { sessions.push({ start: connected ? activityMoment(connected) : null, end: activityMoment(event), duration: event.fields.session || 'unknown', position: event.fields.pos || null }); connected = null; }
  }
  if (connected) sessions.push({ start: activityMoment(connected), end: null, duration: 'Em aberto', position: null });
  const modCounts = [...new Set(ordered.filter((event) => event.type === 'MOD_LIST').map((event) => Number(event.fields.count)).filter(Number.isFinite))];
  const alerts = [];
  const unknownSessions = sessions.filter((session) => session.duration === 'unknown').length;
  if (unknownSessions) alerts.push(`${unknownSessions} desconexão(ões) sem duração de sessão.`);
  if ((eventCounts.BUILD_REMOVE || 0) >= 50) alerts.push(`Volume elevado de remoções: ${eventCounts.BUILD_REMOVE}.`);
  if ((eventCounts.ITEM_DROP || 0) >= 100) alerts.push(`Volume elevado de itens descartados: ${eventCounts.ITEM_DROP}.`);
  if (modCounts.length > 1) alerts.push(`Quantidade de mods variou entre as sessões: ${modCounts.join(', ')}.`);
  return { total: ordered.length, connections: eventCounts.CONNECTED || 0, disconnections: eventCounts.DISCONNECTED || 0, eventCounts, sessions: sessions.slice(-20).reverse(), pickups: ranked(ordered, 'PICKUP', 'item'), drops: ranked(ordered, 'ITEM_DROP', 'item'), builds: ranked(ordered, 'BUILD', 'piece'), removals: ranked(ordered, 'BUILD_REMOVE', 'piece'), modCounts, alerts, lastActivity: ordered.length ? activityMoment(ordered.at(-1)) : null };
}

function runLevels(admin, token, job) {
  return runCharacterLevelsJob({
    job,
    list: async () => {
      const listings = await Promise.all(['server_1', 'server_2'].map(async (server) => {
        const [files, adminlist] = await Promise.all([charactersIn(server), ptero(`/api/client/servers/${serverId(server)}/files/contents?file=${encodeURIComponent(ADMINLIST_PATH)}`, { text: true })]);
        return { server, files, adminIds: parseAdminSteamIds(adminlist) };
      }));
      const characters = listings.flatMap(({ server, files }) => files.map((file) => ({ ...file, server })));
      const adminIdsByServer = Object.fromEntries(listings.map(({ server, adminIds }) => [server, adminIds]));
      return excludeServerAdmins(characters, adminIdsByServer).sort((a, b) => `${a.characterName}-${a.steamId}`.localeCompare(`${b.characterName}-${b.steamId}`, 'pt-BR'));
    },
    read: async (character) => {
      if (character.size > MAX_CHARACTER_SIZE) throw new Error('O arquivo de personagem excede 8 MB.');
      const payload = await ptero(`/api/client/servers/${serverId(character.server)}/files/contents?file=${encodeURIComponent(character.path)}`, { binary: true });
      if (!payload.byteLength || payload.byteLength > MAX_CHARACTER_SIZE) throw new Error('Arquivo de personagem inválido ou maior que 8 MB.');
      return payload;
    },
    parse: parseFch,
    readBalances: async () => {
      const path = '/BepInEx/config/Marketplace/SavedData/DB.db';
      const payload = await ptero(`/api/client/servers/${serverId('server_1')}/files/contents?file=${encodeURIComponent(path)}`, { binary: true });
      if (!payload.byteLength || payload.byteLength > 64 * 1024 * 1024) throw new Error('Arquivo do marketplace vazio ou maior que 64 MB.');
      return readMarketplaceBank(payload);
    },
    save: async (changes) => {
      const { data, error } = await admin.from('character_levels_job').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', true).eq('token', token).eq('status', 'running').select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Sincronização cancelada ou substituída.');
    },
    continueJob: async () => {
      // Never use request headers/Host as a target. This is a private, rotating capability.
      const host = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL : process.env.VERCEL_URL;
      if (!host || !/^[a-z0-9.-]+$/i.test(host)) throw new Error('Endereço da execução em segundo plano não configurado.');
      const response = await fetch(`https://${host}/api/character-files`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {}) },
        body: JSON.stringify({ action: 'levels-continue', token }), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`Falha ao continuar a sincronização no servidor (${response.status}).`);
    },
  }).catch((error) => console.error('Falha na sincronização de níveis:', error.message));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Método não permitido.' });
  try {
    const action = req.body?.action || 'list';
    if (action === 'levels-continue') {
      const oldToken = req.body?.token;
      if (typeof oldToken !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(oldToken)) return send(res, 403, { error: 'Execução inválida.' });
      const admin = createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
      const token = randomUUID();
      const { data: job, error } = await admin.from('character_levels_job').update({ token, updated_at: new Date().toISOString() }).eq('id', true).eq('token', oldToken).eq('status', 'running').select('queue,entries').maybeSingle();
      if (error) throw error;
      if (!job) return send(res, 409, { error: 'Execução cancelada, substituída ou já iniciada.' });
      waitUntil(runLevels(admin, token, job));
      return send(res, 202, { accepted: true });
    }
    const admin = await auth(req);
    if (['levels-status', 'levels-sync', 'levels-cancel'].includes(action)) {
      if (action === 'levels-cancel') {
        const { error } = await admin.from('character_levels_job').update({ status: 'cancelled', token: randomUUID(), queue: null, entries: [], error: null, updated_at: new Date().toISOString() }).eq('id', true).eq('status', 'running');
        if (error) throw error;
      }
      if (action === 'levels-sync') {
        const token = randomUUID();
        const { data: acquired, error } = await admin.rpc('start_character_levels_job', { p_token: token });
        if (error) throw error;
        if (acquired) waitUntil(runLevels(admin, token));
      }
      const { data: job, error } = await admin.from('character_levels_job').select('status,done,total,rows,synced_at,error,updated_at').eq('id', true).maybeSingle();
      if (error) throw error;
      if (job?.status === 'running' && Date.now() - new Date(job.updated_at).getTime() > 360_000) {
        job.status = 'failed'; job.error = 'A sincronização foi interrompida no servidor. Sincronize novamente.';
      }
      res.setHeader?.('Cache-Control', 'no-store');
      return send(res, 200, { job });
    }
    if (action === 'list') {
      const listings = await Promise.all(['server_1', 'server_2'].map(async (server) => [server, await charactersIn(server)]));
      const characters = listings.flatMap(([server, files]) => files.map((file) => ({ ...file, server })));
      return send(res, 200, { characters: characters.sort((a, b) => `${a.characterName}-${a.steamId}`.localeCompare(`${b.characterName}-${b.steamId}`, 'pt-BR')) });
    }
    if (action === 'activity') {
      const steamid = String(req.body?.steamid || ''); const name = String(req.body?.name || ''); const server = req.body?.server;
      if (!/^\d{10,25}$/.test(steamid)) return send(res, 400, { error: 'Steam ID inválido.' });
      if (!validServer(server)) return send(res, 400, { error: 'Servidor do personagem inválido.' });
      const allActivity = (await activityFor(server, steamid, name)).sort((a, b) => `${b.path}/${b.time}`.localeCompare(`${a.path}/${a.time}`));
      return send(res, 200, { activity: allActivity, summary: summarizeActivity(allActivity) });
    }
    if (action !== 'read' || !validServer(req.body?.server) || !safePath(req.body?.path) || !/\.fch$/i.test(req.body.path)) return send(res, 400, { error: 'Solicitação de personagem inválida.' });
    const payload = await ptero(`/api/client/servers/${serverId(req.body.server)}/files/contents?file=${encodeURIComponent(req.body.path)}`, { binary: true });
    if (!payload.byteLength || payload.byteLength > MAX_CHARACTER_SIZE) return send(res, 413, { error: 'O arquivo de personagem é inválido ou excede 8 MB.' });
    return send(res, 200, { contentBase64: Buffer.from(payload).toString('base64') });
  } catch (error) { return send(res, error.status || 500, { error: error.message || 'Falha ao obter personagens.' }); }
}

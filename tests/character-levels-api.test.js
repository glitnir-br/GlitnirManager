import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/character-files.js';

const originalFetch = globalThis.fetch;
const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }, setHeader() {} });
const request = (action, extra = {}) => ({ method: 'POST', headers: { authorization: 'Bearer session' }, body: { action, ...extra } });
test.beforeEach(() => {
  process.env.SUPABASE_URL = 'https://supabase.example.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
});
test.afterEach(() => { globalThis.fetch = originalFetch; });

function authFetch(input) {
  const url = String(input);
  if (url.includes('/auth/v1/user')) return Response.json({ id: 'user', email: 'admin@example.test' });
  if (url.includes('/rest/v1/user_profiles')) return Response.json({ role: 'adm_principal', status: 'ativo' });
  if (url.includes('/rest/v1/role_permissions')) return Response.json([]);
  return null;
}

test('cancel requires an authenticated session', async () => {
  const res = response();
  await handler({ ...request('levels-cancel'), headers: {} }, res);
  assert.equal(res.code, 401);
});

test('cancel revokes the worker and clears its queue without deleting the published snapshot', async () => {
  let patch;
  globalThis.fetch = async (input, options) => {
    const auth = authFetch(input);
    if (auth) return auth;
    const url = String(input);
    assert.ok(url.includes('/rest/v1/character_levels_job'));
    if (options.method === 'PATCH') {
      assert.equal(new URL(url).searchParams.get('status'), 'eq.running');
      patch = JSON.parse(options.body);
      return new Response(null, { status: 204 });
    }
    return Response.json({ status: 'cancelled', done: 1, total: 2, rows: [{ characterName: 'Previous' }], synced_at: '2026-11-29T12:00:00Z', error: null, updated_at: new Date().toISOString() });
  };
  const res = response();
  await handler(request('levels-cancel'), res);
  assert.equal(res.code, 200);
  assert.equal(patch.status, 'cancelled');
  assert.equal(patch.queue, null);
  assert.deepEqual(patch.entries, []);
  assert.equal(patch.rows, undefined);
  assert.match(patch.token, /^[0-9a-f-]{36}$/);
  assert.equal(res.body.job.rows[0].characterName, 'Previous');
});

test('start joins an already running server job without starting a second worker', async () => {
  globalThis.fetch = async (input) => {
    const auth = authFetch(input);
    if (auth) return auth;
    const url = String(input);
    if (url.includes('/rpc/start_character_levels_job')) return Response.json(false);
    assert.ok(url.includes('/rest/v1/character_levels_job'));
    const select = new URL(url).searchParams.get('select');
    assert.ok(!select.includes('token') && !select.includes('queue') && !select.includes('entries'));
    return Response.json({ status: 'running', done: 7, total: 20, rows: [], updated_at: new Date().toISOString() });
  };
  const res = response();
  await handler(request('levels-sync'), res);
  assert.equal(res.code, 200);
  assert.equal(res.body.job.done, 7);
});

test('internal continuation rejects malformed and revoked capabilities', async () => {
  const invalid = response();
  await handler(request('levels-continue', { token: 'invalid' }), invalid);
  assert.equal(invalid.code, 403);
  globalThis.fetch = async (input, options) => {
    assert.ok(String(input).includes('/rest/v1/character_levels_job'));
    assert.equal(options.method, 'PATCH');
    return Response.json([]);
  };
  const revoked = response();
  await handler(request('levels-continue', { token: '11111111-1111-4111-8111-111111111111' }), revoked);
  assert.equal(revoked.code, 409);
});

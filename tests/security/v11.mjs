// V11 security stream (F-008 … F-013) on a real PostgreSQL database and a real API process.
// node tests/security/v11.mjs [--only=f008,f009,...]
// Uses the shared harness: recreates the public schema of <db>_test. Synthetic data only.
// Several working copies on one machine: FAIZA_TEST_API_PORT and FAIZA_TEST_DB select an isolated port and database.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import {spawn} from 'node:child_process';
import zlib from 'node:zlib';
import {startApi} from '../support/v81-harness.mjs';
import {testBase} from '../support/environment.mjs';

const only = process.argv.find(x => x.startsWith('--only='))?.split('=')[1]?.split(',') ?? null;
const enabled = id => !only || only.includes(id);

// Publicly reachable operations by design (F-008). Everything else in OpenAPI must answer 401 without a valid session.
export const PUBLIC_OPERATIONS = new Set([
  'GET /health', 'GET /health/live', 'GET /health/ready', 'GET /api/time',
  'POST /api/auth/login', 'POST /api/auth/refresh',
  'POST /api/auth/forgot-password', 'POST /api/auth/reset-password/check', 'POST /api/auth/reset-password',
  'GET /api/auth/apple/status', 'GET /api/auth/apple/start', 'POST /api/apple/callback',
]);

const api = await startApi({name: 'v11sec', extra: {RateLimits__session: '1000'}});
const {expect, test, results, sql, request} = api;

// A JWT with the right issuer/audience but a foreign signing key, and an unsigned one ("alg": "none").
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function forgedToken(alg = 'HS256') {
  const header = b64({alg, typ: 'JWT'});
  const now = Math.floor(Date.now() / 1000);
  const payload = b64({'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': '00000000-0000-0000-0000-000000000001',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': 'admin', session_version: '0', sid: crypto.randomUUID(), iss: 'FaizaCash', aud: 'FaizaCash', exp: now + 600, nbf: now - 10});
  if (alg === 'none') return `${header}.${payload}.`;
  const signature = crypto.createHmac('sha256', 'attacker-key-'.repeat(4)).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

// Valid RGBA PNG with correct CRCs: the server checks the signature and decodes the image.
function pngImage(width, height) {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 0x80)]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

const sampleValue =(op, name) => {
  const schema = (op.parameters || []).find(p => p.name === name)?.schema || {};
  if (schema.format === 'uuid') return '00000000-0000-0000-0000-000000000001';
  if (schema.type === 'integer' || /int/.test(schema.format || '')) return '1';
  if (schema.format === 'date') return '2026-01-01';
  const choice = /^\^\(([a-z_]+)/.exec(schema.pattern || '');
  return choice ? choice[1] : 'x';
};

async function sweep(doc, authorization) {
  const exposed = [], publicStatus = {};
  let checked = 0;
  for (const [route, methods] of Object.entries(doc.paths)) for (const [method, op] of Object.entries(methods)) {
    const key = method.toUpperCase() + ' ' + route;
    const url = testBase + route.replace(/\{([^}]+)\}/g, (_, name) => sampleValue(op, name));
    const response = await fetch(url, {method: method.toUpperCase(), redirect: 'manual',
      headers: {'X-Faiza-Request': '1', 'Content-Type': 'application/json', ...(authorization ? {Authorization: authorization} : {})},
      body: method === 'get' || method === 'head' ? undefined : '{}'});
    await response.arrayBuffer();
    if (PUBLIC_OPERATIONS.has(key)) { publicStatus[key] = response.status; continue; }
    checked++;
    if (response.status !== 401) exposed.push(`${key} → ${response.status}`);
  }
  return {exposed, checked, publicStatus};
}

try {
  const admin = await api.bootstrapAdmin();

  if (enabled('f008')) {
    const doc = await (await fetch(testBase + '/openapi/v1.json')).json();
    const operations = Object.entries(doc.paths).flatMap(([route, methods]) => Object.keys(methods).map(m => m.toUpperCase() + ' ' + route));

    await test('F-008: every public allowlist entry is a real mapped operation (no stale exemptions)', async () => {
      const missing = [...PUBLIC_OPERATIONS].filter(key => !operations.includes(key));
      assert.deepEqual(missing, [], 'allowlisted operations absent from OpenAPI');
    });

    await test('F-008: anonymous sweep — every mapped operation except the public allowlist answers 401', async () => {
      const {exposed, checked, publicStatus} = await sweep(doc, null);
      console.log(`  anonymous: ${checked} protected operations → 401; public: ${JSON.stringify(publicStatus)}`);
      assert.ok(checked > 250, 'OpenAPI lists the API routes: ' + checked);
      assert.deepEqual(exposed, [], 'operations reachable without a session');
      // The intended public endpoints really work without a token (no accidental lock-out by the fallback policy).
      assert.equal(publicStatus['GET /health'], 200);
      assert.equal(publicStatus['GET /health/live'], 200);
      assert.equal(publicStatus['GET /api/time'], 200);
      assert.equal(publicStatus['GET /api/auth/apple/status'], 200);
      assert.equal(publicStatus['POST /api/auth/login'], 401, 'login is reachable and rejects empty credentials');
      // Recovery mail is not configured in the test stand: 503 mail_not_configured is the documented answer.
      for (const [key, status] of Object.entries(publicStatus))
        assert.ok(status < 500 || (key === 'POST /api/auth/forgot-password' && status === 503), `${key} → ${status}`);
    });

    await test('F-008: forged-signature and unsigned (alg=none) tokens are rejected on every protected operation', async () => {
      for (const alg of ['HS256', 'none']) {
        const {exposed, checked} = await sweep(doc, 'Bearer ' + forgedToken(alg));
        console.log(`  ${alg}: ${checked} protected operations checked`);
        assert.deepEqual(exposed, [], `operations reachable with a ${alg} token`);
      }
    });

    await test('F-008: unmapped /api paths and OpenAPI-hidden verbs do not leak data', async () => {
      // Raw request paths: fetch() would normalise dot segments on the client before the server sees them.
      const raw = path => new Promise((resolve, reject) => {
        const url = new URL(testBase);
        http.get({host: url.hostname, port: url.port, path, headers: {'X-Faiza-Request': '1'}}, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
      });
      for (const path of ['/api/does-not-exist', '/api/users/../audit', '/api/%2e%2e/audit', '/api/users/%2e%2e/audit', '/api//users']) {
        const status = await raw(path);
        assert.ok([401, 404, 400].includes(status), `${path} → ${status}`);
      }
      assert.equal((await fetch(testBase + '/api/users', {method: 'OPTIONS'})).status < 500, true);
    });

    await test('F-008: authenticated access and avatars still work (fallback policy does not over-block)', async () => {
      assert.equal((await request('/auth/me')).status, 200);
      assert.equal((await request('/users')).status, 200);
      const anonymousAvatar = await fetch(`${testBase}/api/users/${(await expect('/auth/me')).id}/avatar`);
      assert.equal(anonymousAvatar.status, 401, 'avatar requires a session');
      const avatar = await request(`/users/${(await expect('/auth/me')).id}/avatar`);
      assert.ok([200, 404].includes(avatar.status), 'avatar route reachable with a session: ' + avatar.status);
    });
  }

  // The SPA is served by Vite (development) or nginx (production), never by the API; the API is reached through /api.
  if (enabled('spa')) {
    const webPort = process.env.FAIZA_TEST_WEB_PORT || '5183';
    const web = `http://127.0.0.1:${webPort}`;
    const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', webPort, '--strictPort'],
      {cwd: 'frontend', env: {...process.env, API_PROXY: testBase}, stdio: 'ignore'});
    try {
      for (let i = 0; i < 120; i++) { try { if ((await fetch(web)).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); if (i === 119) throw new Error('Vite did not start'); }
      await test('F-008: SPA shell, static modules, proxied health and avatars work through the web server', async () => {
        const index = await fetch(web + '/');
        assert.equal(index.status, 200);
        const html = await index.text();
        assert.match(html, /<div id="root">/);
        const script = /<script type="module" src="([^"]+)"/.exec(html.replace(/<script type="module">[\s\S]*?<\/script>/g, ''))?.[1];
        assert.ok(script, 'index.html references the application module');
        assert.equal((await fetch(web + script)).status, 200, 'application module is served without a token');
        assert.equal((await fetch(web + '/#/cashbook')).status, 200, 'client routes load the shell');
        assert.equal((await fetch(web + '/api/time')).status, 200, 'public API reachable through the proxy');
        assert.equal((await fetch(web + '/api/users', {headers: {'X-Faiza-Request': '1'}})).status, 401, 'protected API closed through the proxy');
        const me = await expect('/auth/me');
        const upload = await fetch(web + '/api/profile/avatar', {method: 'PUT', body: pngImage(256, 256), headers: {'Content-Type': 'image/png', 'X-Faiza-Request': '1', Authorization: 'Bearer ' + api.state.token}});
        assert.ok(upload.ok, 'avatar upload through the proxy: ' + upload.status);
        const photo = await fetch(`${web}/api/users/${me.id}/avatar`, {headers: {Authorization: 'Bearer ' + api.state.token}});
        assert.equal(photo.status, 200, 'avatar download with a session');
        assert.match(photo.headers.get('content-type') || '', /^image\//);
        assert.equal((await fetch(`${web}/api/users/${me.id}/avatar`)).status, 401, 'avatar download without a session');
      });
    } finally { vite.kill(); }
  }
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 security: ${results.length - failed}/${results.length} passed`);
}

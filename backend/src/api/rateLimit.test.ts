import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { RATE_LIMIT_MAX, registerRateLimit } from './rateLimit.js';
import { TRUSTED_PROXIES } from './trustedProxies.js';

async function buildApp() {
  const app = Fastify({ trustProxy: TRUSTED_PROXIES });
  await registerRateLimit(app);
  for (const url of [
    '/',
    '/assets/index-abc.js',
    '/fonts/satoshi.woff2',
    '/api/auth/*',
    '/api/trpc/:path',
    '/mcp',
    '/.well-known/oauth-authorization-server',
  ]) {
    app.get(url, async () => 'ok');
  }
  return app;
}

test('static files are never limited and never eat into the API quota', async () => {
  const app = await buildApp();
  for (let i = 0; i < RATE_LIMIT_MAX + 10; i++) {
    for (const url of ['/', '/assets/index-abc.js', '/fonts/satoshi.woff2']) {
      assert.equal((await app.inject(url)).statusCode, 200);
    }
  }
  const session = await app.inject('/api/auth/get-session');
  assert.equal(session.statusCode, 200);
  assert.equal(session.headers['x-ratelimit-remaining'], String(RATE_LIMIT_MAX - 1));
});

test('every backend surface shares the quota and gets a 429 past it', async () => {
  const app = await buildApp();
  for (let i = 0; i < RATE_LIMIT_MAX; i++) {
    assert.equal((await app.inject('/api/trpc/devices.list')).statusCode, 200);
  }
  for (const url of [
    '/api/trpc/devices.list',
    '/api/auth/get-session',
    '/mcp',
    '/.well-known/oauth-authorization-server',
    '/%61pi/auth/get-session',
  ]) {
    assert.equal((await app.inject(url)).statusCode, 429, url);
  }
});

async function remaining(app: Awaited<ReturnType<typeof buildApp>>, remoteAddress: string, forwardedFor: string) {
  const response = await app.inject({ url: '/mcp', remoteAddress, headers: { 'x-forwarded-for': forwardedFor } });
  return Number(response.headers['x-ratelimit-remaining']);
}

test('visitors behind the reverse proxy each get their own quota', async () => {
  const app = await buildApp();
  assert.equal(await remaining(app, '172.18.0.2', '203.0.113.1'), RATE_LIMIT_MAX - 1);
  assert.equal(await remaining(app, '172.18.0.2', '203.0.113.1'), RATE_LIMIT_MAX - 2);
  assert.equal(await remaining(app, '172.18.0.2', '203.0.113.2'), RATE_LIMIT_MAX - 1);
});

test('a forged X-Forwarded-For does not give a fresh quota', async () => {
  const app = await buildApp();
  // Through the proxy, which appends the real address after whatever the client sent.
  await remaining(app, '172.18.0.2', '198.51.100.1, 203.0.113.1');
  assert.equal(await remaining(app, '172.18.0.2', '198.51.100.2, 203.0.113.1'), RATE_LIMIT_MAX - 2);
  // Straight to the backend from a public address, without the proxy.
  await remaining(app, '203.0.113.9', '198.51.100.3');
  assert.equal(await remaining(app, '203.0.113.9', '198.51.100.4'), RATE_LIMIT_MAX - 2);
});

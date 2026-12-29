import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { RATE_LIMIT_MAX, registerRateLimit } from './rateLimit.js';

async function buildApp() {
  const app = Fastify();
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

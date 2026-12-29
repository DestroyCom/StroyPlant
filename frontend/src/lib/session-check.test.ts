import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSession, SessionCheckError } from './session-check';

test('returns the session when signed in', async () => {
  assert.deepEqual(await checkSession(async () => ({ data: { user: 'a' }, error: null })), { user: 'a' });
});

test('returns null when the server says there is no session', async () => {
  assert.equal(await checkSession(async () => ({ data: null, error: null })), null);
  assert.equal(await checkSession(async () => ({ data: null, error: { status: 401 } })), null);
});

test('throws when the check itself failed, instead of reporting a sign-out', async () => {
  for (const status of [0, 429, 500, 502]) {
    await assert.rejects(
      checkSession(async () => ({ data: null, error: { status } })),
      SessionCheckError,
    );
  }
  await assert.rejects(
    checkSession(async () => {
      throw new TypeError('Failed to fetch');
    }),
    SessionCheckError,
  );
});

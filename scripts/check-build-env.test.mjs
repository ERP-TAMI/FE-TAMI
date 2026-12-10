import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBuildEnv } from './check-build-env.mjs';

const ok = { VITE_API_BASE_URL: '/api', VITE_APP_NAME: 'TAMI ERP' };

test('accepts the environment-neutral configuration', () => {
  assert.deepEqual(checkBuildEnv(ok), []);
});

test('rejects a missing API base URL', () => {
  assert.equal(checkBuildEnv({ ...ok, VITE_API_BASE_URL: '' }).length, 1);
  assert.equal(checkBuildEnv({ VITE_APP_NAME: 'x' }).length, 1);
});

test('rejects absolute, local and protocol-relative API addresses', () => {
  for (const value of ['http://localhost:3000', 'https://api.dev.example.test', '//api.example.test']) {
    assert.equal(checkBuildEnv({ ...ok, VITE_API_BASE_URL: value }).length, 1, value);
  }
});

test('requires an app name', () => {
  assert.equal(checkBuildEnv({ ...ok, VITE_APP_NAME: ' ' }).length, 1);
});

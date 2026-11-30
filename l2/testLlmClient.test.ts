/// <mls fileReference="_102025_/l2/testLlmClient.test.ts" enhancement="_blank" />

import assert from 'node:assert/strict';
import test from 'node:test';
import { callToolProvider, parseEnvFile } from '/_102025_/l2/testLlmClient.js';

const ENV = [
  'COLLAB_LLM_BASE_URL=https://llm.example/v1/',
  'COLLAB_LLM_TOKEN=secret-token',
  'COLLAB_LLM_ORG_ID=59482d41-517c-4fe5-860a-f47d7ad1911b',
  'COLLAB_LLM_USER_EMAIL=runner@example.com',
].join('\n');

test('parseEnvFile reads the four llm keys and drops a trailing slash', () => {
  const cfg = parseEnvFile(ENV);
  assert.deepEqual(cfg, {
    baseUrl: 'https://llm.example/v1',
    token: 'secret-token',
    org: '59482d41-517c-4fe5-860a-f47d7ad1911b',
    userEmail: 'runner@example.com',
  });
});

for (const key of ['COLLAB_LLM_BASE_URL', 'COLLAB_LLM_TOKEN', 'COLLAB_LLM_ORG_ID', 'COLLAB_LLM_USER_EMAIL']) {
  test(`parseEnvFile names a missing ${key} and does not echo its value`, () => {
    const content = ENV.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=`);
    assert.throws(() => parseEnvFile(content), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, new RegExp(key));
      assert.equal(error.message.includes('secret-token'), false);
      assert.equal(error.message.includes('59482d41'), false);
      assert.equal(error.message.includes('runner@example.com'), false);
      return true;
    });
  });
}

test('callToolProvider sends the token, the org and the user email', async () => {
  const seen: { headers?: Record<string, string> } = {};
  const previous = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    seen.headers = init?.headers as Record<string, string>;
    return new Response('{"choices":[]}', { status: 200 });
  }) as typeof fetch;
  try {
    const cfg = parseEnvFile(ENV);
    await callToolProvider(cfg, {
      modelType: 'code',
      system: 's',
      human: 'h',
      tool: { type: 'function', function: { name: 'submit', parameters: {} } },
    });
  } finally {
    globalThis.fetch = previous;
  }
  assert.equal(seen.headers?.Authorization, 'Bearer secret-token');
  assert.equal(seen.headers?.['X-Org-Id'], '59482d41-517c-4fe5-860a-f47d7ad1911b');
  assert.equal(seen.headers?.['X-User-Id'], 'runner@example.com');
});

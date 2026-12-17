'use strict';
const test = require('node:test');
const assert = require('node:assert');
const api = require('../api/chat.js');
const { handler } = require('../netlify/functions/chat.js');

test.beforeEach(() => {
  api._resetRateLimit();
  process.env.GROQ_API_KEY = 'test-key';
});

const event = (over = {}) => ({
  httpMethod: 'POST',
  headers: { 'x-forwarded-for': '9.9.9.9' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'سلام' }] }),
  isBase64Encoded: false,
  ...over,
});

test('netlify wrapper returns reply', async () => {
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'درود' } }] }) });
  const r = await handler(event());
  assert.strictEqual(r.statusCode, 200);
  assert.deepStrictEqual(JSON.parse(r.body), { reply: 'درود' });
  assert.ok(r.headers['Content-Type'].includes('application/json'));
});

test('netlify wrapper handles bad JSON and GET', async () => {
  let r = await handler(event({ body: '{not json' }));
  assert.strictEqual(r.statusCode, 400);
  r = await handler(event({ httpMethod: 'GET', body: null }));
  assert.strictEqual(r.statusCode, 405);
});

test('netlify wrapper decodes base64 bodies', async () => {
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) });
  const b64 = Buffer.from(JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] })).toString('base64');
  const r = await handler(event({ body: b64, isBase64Encoded: true }));
  assert.strictEqual(r.statusCode, 200);
});

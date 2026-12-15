'use strict';
const test = require('node:test');
const assert = require('node:assert');
const handler = require('../api/chat.js');

function makeRes() {
  return {
    statusCode: 0, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}
const req = (over = {}) => ({
  method: 'POST',
  headers: { 'x-forwarded-for': '1.2.3.4' },
  body: { messages: [{ role: 'user', content: 'سلام' }] },
  ...over,
});

test.beforeEach(() => {
  handler._resetRateLimit();
  process.env.GROQ_API_KEY = 'test-key';
  delete process.env.GROQ_MODEL;
});

test('rejects non-POST', async () => {
  const res = makeRes();
  await handler(req({ method: 'GET' }), res);
  assert.strictEqual(res.statusCode, 405);
});

test('fails clearly when key is missing', async () => {
  delete process.env.GROQ_API_KEY;
  const res = makeRes();
  await handler(req(), res);
  assert.strictEqual(res.statusCode, 500);
  assert.strictEqual(res.body.error, 'server_not_configured');
});

test('rejects invalid bodies', async () => {
  for (const body of [{}, { messages: [] }, { messages: [{ role: 'system', content: 'x' }] },
    { messages: [{ role: 'user', content: '' }] },
    { messages: [{ role: 'user', content: 'x'.repeat(4001) }] },
    { messages: [{ role: 'assistant', content: 'hi' }] }]) {
    const res = makeRes();
    await handler(req({ body }), res);
    assert.strictEqual(res.statusCode, 400);
  }
});

test('returns reply and sends key only upstream', async () => {
  let seen;
  global.fetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'درود' } }] }) };
  };
  const res = makeRes();
  await handler(req(), res);
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(res.body, { reply: 'درود' });
  assert.strictEqual(seen.opts.headers.Authorization, 'Bearer test-key');
  assert.ok(!JSON.stringify(res.body).includes('test-key'));
  assert.strictEqual(JSON.parse(seen.opts.body).messages[0].role, 'system');
});

test('maps upstream 429 and 500', async () => {
  global.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
  let res = makeRes();
  await handler(req(), res);
  assert.strictEqual(res.statusCode, 429);
  global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  res = makeRes();
  await handler(req(), res);
  assert.strictEqual(res.statusCode, 502);
});

test('handles network failure', async () => {
  global.fetch = async () => { throw new Error('down'); };
  const res = makeRes();
  await handler(req(), res);
  assert.strictEqual(res.statusCode, 502);
});

test('rate limits one IP', async () => {
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) });
  let last;
  for (let i = 0; i < 21; i++) { last = makeRes(); await handler(req(), last); }
  assert.strictEqual(last.statusCode, 429);
});

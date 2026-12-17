'use strict';
// Netlify adapter: reuses the same handler as the Vercel version (api/chat.js).
const handler = require('../../api/chat.js');

exports.handler = async (event) => {
  let body = null;
  try {
    if (event.body) {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = JSON.parse(raw);
    }
  } catch (_) {
    body = null;
  }

  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  const result = { statusCode: 200, body: '{}' };
  const res = {
    setHeader(k, v) { headers[k] = v; },
    status(c) { result.statusCode = c; return this; },
    json(b) { result.body = JSON.stringify(b); return this; },
  };

  await handler({ method: event.httpMethod, headers: event.headers || {}, body }, res);
  return { statusCode: result.statusCode, headers, body: result.body };
};

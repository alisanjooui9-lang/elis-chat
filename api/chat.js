'use strict';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'llama-3.3-70b-versatile';
const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;
const UPSTREAM_TIMEOUT_MS = 20000;
const RATE_LIMIT = 20; // requests per IP per minute (best effort, per server instance)
const RATE_WINDOW_MS = 60000;

const SYSTEM_PROMPT =
  'تو دستیار هوشمند فارسی‌زبانی به نام «الیس» هستی. ' +
  'به زبانی که کاربر می‌نویسد پاسخ بده، واضح، دقیق و مختصر. ' +
  'اگر پاسخ را نمی‌دانی، صادقانه بگو و حدس را حقیقت جلوه نده.';

const hits = new Map();

function rateLimited(ip, now = Date.now()) {
  if (hits.size > 2000) hits.clear();
  const entry = hits.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    hits.set(ip, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT;
}

function validateMessages(input) {
  if (!Array.isArray(input) || input.length === 0) return null;
  const out = [];
  for (const m of input.slice(-MAX_MESSAGES)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return null;
    if (typeof m.content !== 'string') return null;
    const content = m.content.trim();
    if (!content || content.length > MAX_CHARS) return null;
    out.push({ role: m.role, content });
  }
  if (out[out.length - 1].role !== 'user') return null;
  return out;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'server_not_configured' });
  }

  const ip = String((req.headers && req.headers['x-forwarded-for']) || 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) {
    return res.status(429).json({ error: 'rate_limited' });
  }

  const messages = validateMessages(req.body && req.body.messages);
  if (!messages) {
    return res.status(400).json({ error: 'invalid_messages' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || DEFAULT_MODEL,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        temperature: 0.6,
        max_tokens: 1024,
      }),
      signal: controller.signal,
    });

    if (upstream.status === 429) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: 'upstream_error' });
    }

    const data = await upstream.json();
    const reply = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : null;
    if (typeof reply !== 'string' || !reply.trim()) {
      return res.status(502).json({ error: 'empty_reply' });
    }
    return res.status(200).json({ reply });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return res.status(504).json({ error: 'timeout' });
    }
    return res.status(502).json({ error: 'upstream_error' });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = handler;
module.exports.validateMessages = validateMessages;
module.exports._resetRateLimit = () => hits.clear();

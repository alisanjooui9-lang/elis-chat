(() => {
  'use strict';

  const KEY = 'elis-chat-history-v1';
  const MAX_KEEP = 20;
  const ERRORS = {
    rate_limited: 'تعداد درخواست‌ها زیاد است. کمی صبر کن و دوباره امتحان کن.',
    timeout: 'پاسخ دیر رسید. دوباره امتحان کن.',
    server_not_configured: 'سرور هنوز تنظیم نشده است (کلید API ثبت نشده).',
    invalid_messages: 'پیام نامعتبر است.',
    default: 'خطایی رخ داد. دوباره امتحان کن.',
  };

  const list = document.getElementById('messages');
  const form = document.getElementById('form');
  const input = document.getElementById('input');
  const sendBtn = document.getElementById('send');
  const clearBtn = document.getElementById('clear');

  let history = load();
  let busy = false;

  function isValid(m) {
    return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
  }
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter(isValid).slice(-MAX_KEEP) : [];
    } catch (_) { return []; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(history.slice(-MAX_KEEP))); } catch (_) { /* storage unavailable */ }
  }

  function bubble(role, text, extra) {
    const el = document.createElement('div');
    el.className = 'msg ' + role + (extra ? ' ' + extra : '');
    el.textContent = text;
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
    return el;
  }

  function render() {
    list.textContent = '';
    if (history.length === 0) {
      const e = document.createElement('p');
      e.className = 'empty';
      e.textContent = 'سلام! من الیس هستم. هر سؤالی داری بپرس.';
      list.appendChild(e);
      return;
    }
    history.forEach((m) => bubble(m.role, m.content));
  }

  function setBusy(v) {
    busy = v;
    sendBtn.disabled = v;
    input.disabled = v;
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
  }

  async function send(text) {
    history.push({ role: 'user', content: text });
    if (history.length === 1) list.textContent = '';
    bubble('user', text);
    const pending = bubble('assistant', 'در حال فکر کردن…', 'pending');
    setBusy(true);

    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-MAX_KEEP) }),
      });
      let data = null;
      try { data = await r.json(); } catch (_) { /* non-JSON response */ }
      if (!r.ok || !data || typeof data.reply !== 'string') {
        throw new Error((data && data.error) || 'default');
      }
      history.push({ role: 'assistant', content: data.reply });
      save();
      pending.remove();
      bubble('assistant', data.reply);
    } catch (err) {
      history.pop(); // drop the unanswered user message so it can be resent
      input.value = text;
      autoGrow();
      pending.className = 'msg error';
      pending.textContent = ERRORS[err.message] || (navigator.onLine ? ERRORS.default : 'اینترنت قطع است.');
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    autoGrow();
    send(text);
  });

  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
  });

  clearBtn.addEventListener('click', () => {
    if (busy) return;
    history = [];
    save();
    render();
  });

  render();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* optional */ });
  }
})();

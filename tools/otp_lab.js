'use strict';

const crypto = require('node:crypto');
const { sealVault, openVault } = require('./ceo_vault');

function createOtpLab(opts = {}) {
  const state = opts.state || {};
  state.sessions ||= [];
  state.audit ||= [];
  state.auditAnchor ||= '0'.repeat(64);
  state.rate ||= [];
  state.telegramUpdates ||= [];
  const adminToken = String(opts.adminToken || '');
  const vaultKey = String(opts.vaultKey || '');
  const secret = crypto.createHash('sha256').update(vaultKey || 'JB_RPE_OTP_LAB_DISABLED').digest();
  const auditKey = secret;
  const maxSessions = 500;
  const clean = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);
  const equal = (a, b) => {
    const x = Buffer.from(String(a || ''));
    const y = Buffer.from(String(b || ''));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };
  const hashCode = (id, code) => crypto.createHmac('sha256', secret).update(id + ':' + code).digest('hex');
  const addAudit = (action, sessionId, details = {}) => {
    const previousHash = state.audit[0]?.hash || state.auditAnchor;
    const entry = { id: crypto.randomUUID(), timestamp: new Date().toISOString(), action, sessionId: sessionId || null, details, previousHash };
    entry.hash = crypto.createHmac('sha256', auditKey).update(previousHash + JSON.stringify(entry)).digest('hex');
    state.audit.unshift(entry);
    if (state.audit.length > 2000) state.auditAnchor = state.audit.pop().hash;
  };
  const save = async () => { if (opts.persist) await opts.persist(); };
  const send = (res, status, data) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(data));
  };
  const readBody = req => new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (Buffer.byteLength(raw) > 16384) { reject(new Error('Request body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
  const authorized = req => !!adminToken && equal(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), adminToken);
  const find = id => state.sessions.find(s => s.id === id);
  const publicSession = s => ({ id: s.id, label: s.label, createdAt: s.createdAt, expiresAt: s.expiresAt, status: s.status, attempts: s.attempts, maxAttempts: s.maxAttempts, verifiedAt: s.verifiedAt || null, delivery: 'simulated-local-gateway' });
  async function createSession(input) {
    const label = clean(input.label, 80);
    if (!label || label.length < 2) return { error: 'A descriptive lab destination label (not a third-party phone number) is required' };
    const now = Date.now();
    state.rate = state.rate.filter(x => now - x.at < 600000);
    const count = state.rate.filter(x => x.label === label).length;
    if (count >= 5) return { error: 'Lab rate limit reached: maximum 5 sessions per label per 10 minutes' };
    const ttl = Number(input.ttlSeconds ?? 120);
    const maxAttemptsAllowed = Number(input.maxAttempts ?? 5);
    if (!Number.isInteger(ttl) || ttl < 30 || ttl > 600) return { error: 'ttlSeconds must be an integer from 30 to 600' };
    if (!Number.isInteger(maxAttemptsAllowed) || maxAttemptsAllowed < 1 || maxAttemptsAllowed > 5) return { error: 'maxAttempts must be an integer from 1 to 5' };
    const id = crypto.randomUUID();
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + ttl * 1000).toISOString();
    const envelope = sealVault({ simulatedMessage: 'JB RPE LAB TEST ONLY. Verification code: ' + code, code }, secret.toString('hex'));
    const session = { id, label, createdAt, expiresAt, status: 'pending', attempts: 0, maxAttempts: maxAttemptsAllowed, codeHash: hashCode(id, code), inboxEnvelope: envelope, verifiedAt: null };
    state.sessions.unshift(session);
    if (state.sessions.length > maxSessions) state.sessions.length = maxSessions;
    state.rate.push({ label, at: now });
    addAudit('otp_lab_session_created', id, { label, ttlSeconds: ttl, maxAttempts: maxAttemptsAllowed, mode: 'synthetic-only' });
    await save();
    return { session };
  }
  async function revealInbox(session) {
    const opened = openVault(session.inboxEnvelope, secret.toString('hex'));
    addAudit('otp_lab_test_message_revealed', session.id, { mode: 'synthetic-only' });
    await save();
    return { sessionId: session.id, label: session.label, message: opened.simulatedMessage, code: opened.code, expiresAt: session.expiresAt, mode: 'synthetic-only' };
  }
  async function verify(session, code) {
    if (session.status === 'verified') return { status: 409, body: { error: 'OTP already consumed; replay rejected', replayRejected: true } };
    if (session.status !== 'pending') return { status: 409, body: { error: 'OTP session is not active', sessionStatus: session.status } };
    if (Date.now() >= Date.parse(session.expiresAt)) {
      session.status = 'expired';
      addAudit('otp_lab_expired', session.id);
      await save();
      return { status: 410, body: { error: 'OTP expired', sessionStatus: 'expired' } };
    }
    if (session.attempts >= session.maxAttempts) {
      session.status = 'locked';
      addAudit('otp_lab_locked', session.id, { attempts: session.attempts });
      await save();
      return { status: 429, body: { error: 'Attempt limit reached', sessionStatus: 'locked' } };
    }
    session.attempts += 1;
    const valid = /^\d{6}$/.test(String(code || '')) && equal(hashCode(session.id, String(code)), session.codeHash);
    if (valid) {
      session.status = 'verified';
      session.verifiedAt = new Date().toISOString();
      addAudit('otp_lab_verified', session.id, { attempts: session.attempts });
      await save();
      return { status: 200, body: { verified: true, replayProtected: true, attempts: session.attempts, session: publicSession(session) } };
    }
    if (session.attempts >= session.maxAttempts) session.status = 'locked';
    addAudit('otp_lab_invalid_attempt', session.id, { attempt: session.attempts, locked: session.status === 'locked' });
    await save();
    return { status: session.status === 'locked' ? 429 : 401, body: { verified: false, attempts: session.attempts, remainingAttempts: Math.max(0, session.maxAttempts - session.attempts), sessionStatus: session.status } };
  }
  function verifyAudit() {
    let expected = state.auditAnchor;
    for (const entry of [...state.audit].reverse()) {
      const { hash, ...base } = entry;
      if (entry.previousHash !== expected) return { valid: false, entriesChecked: state.audit.length };
      const calculated = crypto.createHmac('sha256', auditKey).update(entry.previousHash + JSON.stringify(base)).digest('hex');
      if (!equal(calculated, hash)) return { valid: false, entriesChecked: state.audit.length };
      expected = hash;
    }
    return { valid: true, entriesChecked: state.audit.length, headHash: state.audit[0]?.hash || state.auditAnchor };
  }
  async function telegramReply(chatId, text) {
    if (!opts.telegramBotToken || !opts.telegramChatId || String(chatId) !== String(opts.telegramChatId)) return false;
    try {
      const response = await fetch('https://api.telegram.org/bot' + opts.telegramBotToken + '/sendMessage', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: opts.telegramChatId, text: String(text).slice(0, 3500), disable_web_page_preview: true })
      });
      const result = await response.json().catch(() => ({}));
      return response.ok && result.ok === true;
    } catch { return false; }
  }
  async function handleTelegram(req, res) {
    if (!vaultKey) { send(res, 503, { error: 'OTP Lab unavailable: configure JB_RPE_VAULT_KEY' }); return true; }
    if (!opts.telegramBotToken || !opts.telegramWebhookSecret || !opts.telegramChatId) {
      send(res, 503, { error: 'Telegram bot token, webhook secret, and allowlisted chat ID must all be configured' }); return true;
    }
    if (!equal(req.headers['x-telegram-bot-api-secret-token'], opts.telegramWebhookSecret)) {
      send(res, 401, { error: 'Telegram webhook authentication failed' }); return true;
    }
    const update = await readBody(req);
    const message = update.message;
    if (!message?.chat?.id || String(message.chat.id) !== String(opts.telegramChatId)) {
      send(res, 200, { ok: true, ignored: true }); return true;
    }
    const updateId = Number.isSafeInteger(update.update_id) ? update.update_id : null;
    const cached = updateId === null ? null : state.telegramUpdates.find(x => x.updateId === updateId);
    if (cached) {
      const sent = await telegramReply(message.chat.id, cached.reply);
      cached.replySent = sent;
      cached.lastAttemptAt = new Date().toISOString();
      await save();
      send(res, sent ? 200 : 502, sent ? { ok: true, duplicate: true, replySent: true } : { error: 'Telegram reply failed; retry the webhook delivery' });
      return true;
    }
    const text = clean(message.text, 500);
    const parts = text.split(/\s+/);
    let reply = 'Commands: /otp new <lab-label> | /otp inbox <session-id> | /otp verify <session-id> <six-digit-code> | /otp status';
    if (parts[0] === '/otp' && parts[1] === 'new' && parts.slice(2).join(' ').length >= 2) {
      const result = await createSession({ label: parts.slice(2).join(' ') });
      reply = result.error || ('Created synthetic OTP lab session: ' + result.session.id + '\nUse /otp inbox ' + result.session.id + ' to inspect the simulated test message.');
    } else if (parts[0] === '/otp' && parts[1] === 'inbox' && parts[2]) {
      const session = find(parts[2]);
      if (!session) reply = 'Session not found.';
      else { const inbox = await revealInbox(session); reply = inbox.message + '\nSession: ' + inbox.sessionId + '\nThis is a synthetic lab code, not a real SMS.'; }
    } else if (parts[0] === '/otp' && parts[1] === 'verify' && parts[2] && parts[3]) {
      const session = find(parts[2]);
      if (!session) reply = 'Session not found.';
      else { const result = await verify(session, parts[3]); reply = JSON.stringify(result.body); }
    } else if (parts[0] === '/otp' && parts[1] === 'status') {
      reply = 'OTP lab: synthetic-only; sessions=' + state.sessions.length + '; audit=' + verifyAudit().valid;
    }
    let updateRecord = null;
    if (updateId !== null) {
      updateRecord = { updateId, reply, replySent: false, createdAt: new Date().toISOString() };
      state.telegramUpdates.unshift(updateRecord);
      if (state.telegramUpdates.length > 1000) state.telegramUpdates.length = 1000;
      await save();
    }
    const sent = await telegramReply(message.chat.id, reply);
    if (updateRecord) { updateRecord.replySent = sent; updateRecord.lastAttemptAt = new Date().toISOString(); await save(); }
    send(res, sent ? 200 : 502, sent ? { ok: true, processed: true, replySent: true } : { error: 'Telegram reply failed; retry the webhook delivery' });
    return true;
  }
  async function handle(req, res, url) {
    const pathname = url.pathname;
    if (pathname === '/api/telegram/webhook' && req.method === 'POST') return handleTelegram(req, res);
    if (!pathname.startsWith('/api/otp-lab/')) return false;
    if (!vaultKey) { send(res, 503, { error: 'OTP Lab unavailable: configure JB_RPE_VAULT_KEY so encrypted test messages remain decryptable across restarts' }); return true; }
    if (!authorized(req)) { send(res, 401, { error: 'Valid admin API token required' }); return true; }
    if (req.method === 'POST' && pathname === '/api/otp-lab/sessions') {
      const input = await readBody(req);
      const result = await createSession(input);
      if (result.error) send(res, 400, { error: result.error });
      else send(res, 201, { created: true, session: publicSession(result.session), inboxPath: '/api/otp-lab/sessions/' + result.session.id + '/inbox' });
      return true;
    }
    if (req.method === 'GET' && pathname === '/api/otp-lab/sessions') {
      send(res, 200, { mode: 'synthetic-only', sessions: state.sessions.map(publicSession) }); return true;
    }
    if (req.method === 'GET' && pathname === '/api/otp-lab/audit/verify') {
      send(res, 200, verifyAudit()); return true;
    }
    const inboxMatch = pathname.match(/^\/api\/otp-lab\/sessions\/([a-f0-9-]+)\/inbox$/);
    if (req.method === 'GET' && inboxMatch) {
      const session = find(inboxMatch[1]);
      if (!session) send(res, 404, { error: 'Session not found' });
      else send(res, 200, await revealInbox(session));
      return true;
    }
    const verifyMatch = pathname.match(/^\/api\/otp-lab\/sessions\/([a-f0-9-]+)\/verify$/);
    if (req.method === 'POST' && verifyMatch) {
      const session = find(verifyMatch[1]);
      if (!session) { send(res, 404, { error: 'Session not found' }); return true; }
      const input = await readBody(req);
      const result = await verify(session, input.code);
      send(res, result.status, result.body);
      return true;
    }
    send(res, 404, { error: 'OTP lab route not found' });
    return true;
  }
  return { handle, state };
}

module.exports = { createOtpLab };

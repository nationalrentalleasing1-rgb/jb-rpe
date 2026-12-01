'use strict';

const crypto = require('node:crypto');

const platforms = Object.freeze([
  { id: 'generic-web', name: 'Generic website', category: 'website', mode: 'browser_or_official_api', capabilities: ['account_inventory','profile_metadata','verification_handoff','security_review'] },
  { id: 'meta', name: 'Meta (Facebook / Instagram / Threads)', category: 'social', mode: 'official_api_or_user_flow', capabilities: ['oauth','profile_metadata','publishing_where_api_allows','security_review'] },
  { id: 'youtube', name: 'YouTube', category: 'publishing', mode: 'official_api_or_user_flow', capabilities: ['oauth','channel_metadata','publishing_where_api_allows','security_review'] },
  { id: 'tiktok', name: 'TikTok', category: 'social', mode: 'official_api_or_user_flow', capabilities: ['oauth_where_available','profile_metadata','security_review'] },
  { id: 'x', name: 'X', category: 'social', mode: 'official_api_or_user_flow', capabilities: ['oauth_where_available','profile_metadata','security_review'] },
  { id: 'linkedin', name: 'LinkedIn', category: 'professional', mode: 'official_api_or_user_flow', capabilities: ['oauth','profile_metadata','security_review'] },
  { id: 'telegram', name: 'Telegram', category: 'messaging', mode: 'official_api_or_user_flow', capabilities: ['bot_api','profile_metadata','security_review'] },
  { id: 'github', name: 'GitHub', category: 'developer', mode: 'official_api_or_user_flow', capabilities: ['oauth','repository_metadata','security_review'] },
  { id: 'discord', name: 'Discord', category: 'community', mode: 'official_api_or_user_flow', capabilities: ['oauth','bot_api','security_review'] }
]);

const authMethods = new Set(['password','totp','webauthn','passkey','oauth2','oidc','saml','email_link','sms','unknown']);
const verificationStates = new Set(['not_started','pending','human_required','verified','failed']);
const mfaStates = new Set(['unknown','not_enabled','enabled','required']);

function clean(value, max = 160) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

function createAccountStore() {
  const accounts = new Map();
  function publicAccount(a) { return { ...a, findings: a.findings.map(x => ({ ...x })) }; }
  return {
    create(input) {
      const platform = platforms.find(p => p.id === input.platform);
      if (!platform) throw new Error('Unsupported platform identifier');
      if (input.ownerConfirmed !== true) throw new Error('Explicit account ownership or administration confirmation is required');
      const displayName = clean(input.displayName, 120);
      const providerAccountId = clean(input.providerAccountId, 160);
      if (!displayName || !providerAccountId) throw new Error('displayName and providerAccountId are required');
      const methods = Array.isArray(input.authMethods) ? input.authMethods.filter(x => authMethods.has(x)).slice(0, 10) : [];
      const now = new Date().toISOString();
      const account = {
        id: crypto.randomUUID(), platform: platform.id, platformName: platform.name,
        displayName, providerAccountId, accountUrl: clean(input.accountUrl, 500),
        status: 'active', authMethods: [...new Set(methods)],
        mfaStatus: mfaStates.has(input.mfaStatus) ? input.mfaStatus : 'unknown',
        verificationStatus: 'not_started', notes: clean(input.notes, 500),
        createdAt: now, updatedAt: now, findings: []
      };
      accounts.set(account.id, account);
      return publicAccount(account);
    },
    list() { return [...accounts.values()].map(publicAccount); },
    get(id) { const a = accounts.get(id); return a ? publicAccount(a) : null; },
    update(id, input) {
      const a = accounts.get(id); if (!a) return null;
      if (input.displayName !== undefined) a.displayName = clean(input.displayName, 120);
      if (input.notes !== undefined) a.notes = clean(input.notes, 500);
      if (input.status !== undefined && ['active','paused','closed','review'].includes(input.status)) a.status = input.status;
      if (input.mfaStatus !== undefined && mfaStates.has(input.mfaStatus)) a.mfaStatus = input.mfaStatus;
      if (input.authMethods !== undefined && Array.isArray(input.authMethods)) a.authMethods = [...new Set(input.authMethods.filter(x => authMethods.has(x)).slice(0, 10))];
      a.updatedAt = new Date().toISOString();
      return publicAccount(a);
    },
    setVerification(id, state, humanAttested, evidenceRef) {
      const a = accounts.get(id); if (!a) return null;
      if (!verificationStates.has(state)) throw new Error('Unsupported verification state');
      if (state === 'verified' && humanAttested !== true) throw new Error('Verification completion requires explicit human attestation');
      a.verificationStatus = state;
      a.verificationEvidenceRef = clean(evidenceRef, 300);
      a.updatedAt = new Date().toISOString();
      return publicAccount(a);
    },
    addFinding(id, input) {
      const a = accounts.get(id); if (!a) return null;
      const severity = ['info','low','medium','high','critical'].includes(input.severity) ? input.severity : null;
      const summary = clean(input.summary, 500);
      const type = clean(input.type, 80);
      if (!severity || !summary || !type) throw new Error('type, valid severity and summary are required');
      const finding = { id: crypto.randomUUID(), type, severity, summary, testRef: clean(input.testRef, 200), createdAt: new Date().toISOString() };
      a.findings.unshift(finding); if (a.findings.length > 100) a.findings.length = 100;
      a.updatedAt = new Date().toISOString();
      return { ...finding };
    },
    remove(id) { return accounts.delete(id); }
  };
}

module.exports = { platforms, createAccountStore };

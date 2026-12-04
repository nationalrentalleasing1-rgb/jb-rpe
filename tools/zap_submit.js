'use strict';
const fs = require('node:fs');
const { URL } = require('node:url');

const severityMap = new Map([['high','high'],['medium','medium'],['low','low'],['informational','low']]);

function hostOf(value) {
  try {
    const raw = String(value || '').trim();
    const u = new URL(raw.includes('://') ? raw : 'https://' + raw);
    return u.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function safeUri(value) {
  try {
    const u = new URL(String(value));
    return u.origin + u.pathname;
  } catch {
    return '';
  }
}

function parseZapReport(report, allowedAssets) {
  if (!report || !Array.isArray(report.site)) throw new Error('Invalid OWASP ZAP JSON report: site[] is required');
  const allow = new Set((allowedAssets || []).map(hostOf).filter(Boolean));
  if (!allow.size) throw new Error('An explicit JB_RPE_ALLOWED_ASSETS allowlist is required');
  const findings = [];
  const skipped = { outOfScope: 0, lowConfidence: 0, informational: 0, malformed: 0 };
  for (const site of report.site) {
    const host = hostOf(site['@name'] || site.name);
    if (!host || !allow.has(host)) { skipped.outOfScope++; continue; }
    for (const alert of (Array.isArray(site.alerts) ? site.alerts : [])) {
      const confidence = String(alert.confidence || '').toLowerCase();
      if (!['high','medium'].includes(confidence)) { skipped.lowConfidence++; continue; }
      const risk = String(alert.riskdesc || '').split(' ')[0].toLowerCase();
      const severity = severityMap.get(risk);
      if (!severity) { skipped.informational++; continue; }
      const instances = (Array.isArray(alert.instances) ? alert.instances : []).slice(0, 5)
        .map(x => ({ uri: safeUri(x.uri), method: String(x.method || '').slice(0, 12) }))
        .filter(x => x.uri);
      const title = String(alert.name || alert.alert || '').trim().slice(0, 110);
      const description = String(alert.desc || alert.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2800);
      const remediation = String(alert.solution || 'Review the alert and apply the recommended OWASP ZAP remediation.').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2800);
      if (!title || !description || !remediation) { skipped.malformed++; continue; }
      findings.push({
        title,
        severity,
        asset: host,
        description,
        remediation,
        verification: { status: 'confirmed', method: 'authorized_scanner' },
        evidence: {
          scanner: 'OWASP ZAP',
          pluginId: String(alert.pluginid || alert.pluginId || '').slice(0, 40),
          risk: String(alert.riskdesc || '').slice(0, 40),
          confidence: String(alert.confidence || '').slice(0, 40),
          reference: String(alert.reference || '').replace(/<[^>]*>/g, ' ').slice(0, 1200),
          instanceCount: Array.isArray(alert.instances) ? alert.instances.length : 0,
          instances
        }
      });
    }
  }
  return { findings, skipped };
}

async function submitFindings(findings, { baseUrl, agentId, agentToken }) {
  const base = String(baseUrl || '').replace(/\/$/, '');
  if (!base.startsWith('https://')) throw new Error('JB_RPE_URL must use HTTPS');
  if (!agentId || !agentToken) throw new Error('JB_RPE_AGENT_ID and JB_RPE_AGENT_TOKEN are required');
  const results = [];
  for (const finding of findings) {
    const response = await fetch(base + '/api/agents/' + encodeURIComponent(agentId) + '/findings', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + agentToken, 'content-type': 'application/json' },
      body: JSON.stringify(finding),
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error('Finding submission failed (HTTP ' + response.status + '): ' + String(data.error || 'unknown error'));
    results.push({ id: data.id, saved: data.saved === true });
  }
  return results;
}

async function main() {
  const reportPath = process.argv[2];
  if (!reportPath) throw new Error('Usage: node tools/zap_submit.js <zap-report.json>');
  const allowedAssets = String(process.env.JB_RPE_ALLOWED_ASSETS || '').split(',').map(x => x.trim()).filter(Boolean);
  const parsed = parseZapReport(JSON.parse(fs.readFileSync(reportPath, 'utf8')), allowedAssets);
  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify({ acceptedForSubmission: parsed.findings.length, skipped: parsed.skipped }, null, 2));
    return;
  }
  const results = await submitFindings(parsed.findings, {
    baseUrl: process.env.JB_RPE_URL,
    agentId: process.env.JB_RPE_AGENT_ID,
    agentToken: process.env.JB_RPE_AGENT_TOKEN
  });
  console.log(JSON.stringify({ submitted: results.length, ids: results.map(x => x.id), skipped: parsed.skipped }, null, 2));
}

if (require.main === module) main().catch(error => { console.error('ZAP finding submission:', error.message); process.exitCode = 1; });
module.exports = { hostOf, parseZapReport, submitFindings };

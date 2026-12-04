'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseZapReport } = require('../tools/zap_submit');

test('ZAP adapter accepts only allowlisted hosts and medium/high confidence alerts', () => {
  const report = { site: [
    { '@name': 'https://staging.example.test', alerts: [
      { name: 'Missing security header', riskdesc: 'Medium (Medium)', confidence: 'High', pluginid: '10020', desc: '<p>Header missing</p>', solution: '<p>Add the header</p>', instances: [{ uri: 'https://staging.example.test/path?token=do-not-copy', method: 'GET' }] },
      { name: 'Uncertain alert', riskdesc: 'High (High)', confidence: 'Low', desc: 'uncertain', solution: 'review' }
    ] },
    { '@name': 'https://outside.example.test', alerts: [
      { name: 'Out of scope', riskdesc: 'High (High)', confidence: 'High', desc: 'x', solution: 'y' }
    ] }
  ] };
  const parsed = parseZapReport(report, ['staging.example.test']);
  assert.equal(parsed.findings.length, 1);
  assert.equal(parsed.findings[0].asset, 'staging.example.test');
  assert.equal(parsed.findings[0].verification.method, 'authorized_scanner');
  assert.equal(parsed.findings[0].evidence.instances[0].uri, 'https://staging.example.test/path');
  assert.equal(parsed.findings[0].evidence.instances[0].uri.includes('token='), false);
  assert.equal(parsed.skipped.lowConfidence, 1);
  assert.equal(parsed.skipped.outOfScope, 1);
});

test('ZAP adapter requires an explicit asset allowlist', () => {
  assert.throws(() => parseZapReport({ site: [] }, []), /allowlist/);
});

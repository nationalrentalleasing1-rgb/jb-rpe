'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewText } = require('../lib/security-review');

test('static review identifies common risky patterns and redacts secrets', () => {
  const result = reviewText("const password = 'super-secret-value';\\nrejectUnauthorized: false");
  assert.equal(result.findingCount, 2);
  assert.equal(result.counts.critical, 1);
  assert.equal(result.findings.some(x => x.evidence.includes('super-secret-value')), false);
});
test('static review rejects empty and oversized input', () => {
  assert.throws(() => reviewText(' '), TypeError);
  assert.throws(() => reviewText('x'.repeat(65537)), RangeError);
});

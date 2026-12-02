'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { STAGES, REAError, runREA } = require('../lib/rea');

test('REA executes stages in order and passes prior results forward', async () => {
  const calls = [];
  const handlers = Object.fromEntries(STAGES.map(stage => [stage, async context => {
    calls.push(stage);
    return { stage, priorCount: Object.keys(context.previous).length };
  }]));
  const result = await runREA('  inspect project  ', handlers);
  assert.deepEqual(calls, STAGES);
  assert.equal(result.task, 'inspect project');
  assert.equal(result.status, 'verified');
  assert.equal(result.stages.act.priorCount, 2);
});

test('REA rejects empty tasks and missing stage handlers', async () => {
  await assert.rejects(() => runREA(' ', {}), TypeError);
  await assert.rejects(() => runREA('task', {}), error =>
    error instanceof REAError && error.stage === 'research');
});

test('REA stops when cancellation is requested', async () => {
  const controller = new AbortController();
  controller.abort();
  const handlers = Object.fromEntries(STAGES.map(stage => [stage, async () => 'ok']));
  await assert.rejects(() => runREA('task', handlers, { signal: controller.signal }),
    error => error instanceof REAError && error.message === 'Task cancelled');
});

test('REA wraps handler failures with the failing stage', async () => {
  const handlers = Object.fromEntries(STAGES.map(stage => [stage, async () => {
    if (stage === 'act') throw new Error('simulated failure');
    return 'ok';
  }]));
  await assert.rejects(() => runREA('task', handlers), error =>
    error instanceof REAError && error.stage === 'act' &&
    error.message.includes('simulated failure'));
});

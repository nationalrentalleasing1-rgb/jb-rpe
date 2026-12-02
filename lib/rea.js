'use strict';

/**
 * Dependency-free REA task pipeline.
 * Handlers are injected by the host application; this module does not pretend to
 * provide research, model access, network access, or execution tools by itself.
 */
const STAGES = Object.freeze(['research', 'engineer', 'act', 'verify', 'optimize']);

class REAError extends Error {
  constructor(stage, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'REAError';
    this.stage = stage;
  }
}

async function runREA(task, handlers, options = {}) {
  if (!task || typeof task !== 'string' || !task.trim()) {
    throw new TypeError('task must be a non-empty string');
  }
  const results = {};
  const startedAt = new Date().toISOString();
  const signal = options.signal;

  for (const stage of STAGES) {
    if (signal?.aborted) throw new REAError(stage, 'Task cancelled');
    const handler = handlers?.[stage];
    if (typeof handler !== 'function') {
      throw new REAError(stage, `Missing REA handler: ${stage}`);
    }
    try {
      results[stage] = await handler({
        task: task.trim(),
        previous: Object.freeze({ ...results }),
        signal
      });
    } catch (error) {
      throw new REAError(stage, `${stage} stage failed: ${error.message}`, error);
    }
  }

  return Object.freeze({
    task: task.trim(),
    status: 'verified',
    startedAt,
    completedAt: new Date().toISOString(),
    stages: Object.freeze({ ...results })
  });
}

module.exports = { STAGES, REAError, runREA };

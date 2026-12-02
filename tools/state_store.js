'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 1;

function createStateStore(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new TypeError('A non-empty state file path is required');
  }
  const target = path.resolve(filePath);

  function load() {
    if (!fs.existsSync(target)) return { agents: [], events: [] };
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
    } catch {
      throw new Error('Persistent state is unreadable; refusing to reset it');
    }
    if (!parsed || parsed.version !== VERSION || !Array.isArray(parsed.agents) ||
        !Array.isArray(parsed.events) || parsed.events.length > 500) {
      throw new Error('Persistent state schema is invalid; refusing to reset it');
    }
    for (const entry of parsed.agents) {
      if (!Array.isArray(entry) || entry.length !== 2 || !entry[1] ||
          typeof entry[1].id !== 'string' || typeof entry[1].hash !== 'string') {
        throw new Error('Persistent agent record is invalid');
      }
    }
    return { agents: parsed.agents, events: parsed.events };
  }

  function save(agents, events) {
    const dir = path.dirname(target);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const payload = JSON.stringify({
      version: VERSION,
      savedAt: new Date().toISOString(),
      agents: [...agents.entries()],
      events: events.slice(0, 500)
    });
    const temp = path.join(dir, '.' + path.basename(target) + '.' + crypto.randomUUID() + '.tmp');
    let fd;
    try {
      fd = fs.openSync(temp, 'wx', 0o600);
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(temp, target);
      try {
        fs.chmodSync(target, 0o600);
      } catch {}
    } catch (error) {
      if (fd !== undefined) {
        try { fs.closeSync(fd); } catch {}
      }
      try { fs.unlinkSync(temp); } catch {}
      throw error;
    }
  }

  return { load, save, path: target };
}

module.exports = { createStateStore };

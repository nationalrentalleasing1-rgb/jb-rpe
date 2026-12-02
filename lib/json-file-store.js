'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/**
 * Small dependency-free durable store for the current single-process server.
 * Writes are atomic (temporary file + rename); only token hashes are persisted.
 * For multi-instance production deployments, replace this adapter with a shared DB.
 */
class JsonFileStore {
  constructor(directory) {
    if (!directory || typeof directory !== 'string') throw new TypeError('A data directory is required');
    this.directory = path.resolve(directory);
    this.file = path.join(this.directory, 'jb-rpe-state.json');
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  load() {
    let raw;
    try { raw = fs.readFileSync(this.file, 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') return { agents: [], events: [] };
      throw error;
    }
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !Array.isArray(data.agents) || !Array.isArray(data.events)) {
      throw new Error('Persistent state file has an unsupported or invalid format');
    }
    return {
      agents: data.agents.filter(a => a && typeof a.id === 'string' && typeof a.hash === 'string'),
      events: data.events.filter(e => e && typeof e.id === 'string').slice(0, 500)
    };
  }

  save(agents, events) {
    const payload = JSON.stringify({ version: 1, savedAt: new Date().toISOString(), agents, events });
    const temp = path.join(this.directory, '.state-' + crypto.randomUUID() + '.tmp');
    try {
      fs.writeFileSync(temp, payload, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      try { fs.chmodSync(temp, 0o600); } catch {}
      fs.renameSync(temp, this.file);
      try { fs.chmodSync(this.file, 0o600); } catch {}
    } catch (error) {
      try { fs.unlinkSync(temp); } catch {}
      throw error;
    }
  }
}

module.exports = { JsonFileStore };

'use strict';
// JB RPE MCP stdio bridge. Runs locally in each AI client and talks to hosted JB RPE.
const readline = require('node:readline');
const BASE = (process.env.JB_RPE_URL || 'https://jb-rpe.onrender.com').replace(/\/$/, '');
const TOKEN = process.env.JB_RPE_API_TOKEN || '';
const tools = [
  { name: 'jb_rpe_status', description: 'Read JB RPE service and PostgreSQL status.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'jb_rpe_list_agents', description: 'List authorized enrolled devices and online status.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'jb_rpe_list_jobs', description: 'List diagnostic jobs and returned results.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'jb_rpe_list_events', description: 'List security and operational events.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'jb_rpe_queue_diagnostic', description: 'Queue a non-destructive diagnostic on an enrolled device. No shell or arbitrary command execution.', inputSchema: { type: 'object', required: ['agentId','command'], properties: { agentId: { type: 'string' }, command: { type: 'string', enum: ['hostname','system_summary','disk_summary','process_summary','service_summary','agent_logs','workspace_list'] } }, additionalProperties: false } }
];
async function api(path, method='GET', body) {
  const headers = { accept: 'application/json' };
  if (TOKEN) headers.authorization = 'Bearer ' + TOKEN;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({ error: 'Non-JSON response', status: response.status }));
  if (!response.ok) throw new Error('JB RPE HTTP ' + response.status + ': ' + JSON.stringify(data));
  return data;
}
async function callTool(name, args) {
  if (name === 'jb_rpe_status') return api('/api/status');
  if (name === 'jb_rpe_list_agents') return api('/api/agents');
  if (name === 'jb_rpe_list_jobs') return api('/api/jobs');
  if (name === 'jb_rpe_list_events') return api('/api/events');
  if (name === 'jb_rpe_queue_diagnostic') {
    if (!args || typeof args.agentId !== 'string' || !tools[4].inputSchema.properties.command.enum.includes(args.command)) throw new Error('Invalid diagnostic arguments');
    return api('/api/agents/' + encodeURIComponent(args.agentId) + '/jobs', 'POST', { command: args.command });
  }
  throw new Error('Unknown JB RPE tool');
}
function send(message) { process.stdout.write(JSON.stringify(message) + '\\n'); }
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async line => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  if (!req || typeof req.method !== 'string') return;
  if (req.method === 'notifications/initialized' || req.method.startsWith('notifications/')) return;
  const id = req.id;
  try {
    let result;
    if (req.method === 'initialize') result = { protocolVersion: req.params?.protocolVersion || '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'jb-rpe', version: '1.0.0' } };
    else if (req.method === 'ping') result = {};
    else if (req.method === 'tools/list') result = { tools };
    else if (req.method === 'tools/call') {
      try { const data = await callTool(req.params?.name, req.params?.arguments || {}); result = { content: [{ type: 'text', text: JSON.stringify(data) }], isError: false }; }
      catch (e) { result = { content: [{ type: 'text', text: e.message }], isError: true }; }
    } else if (req.method === 'resources/list') result = { resources: [] };
    else if (req.method === 'prompts/list') result = { prompts: [] };
    else { if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } }); return; }
    if (id !== undefined) send({ jsonrpc: '2.0', id, result });
  } catch (e) {
    if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
});

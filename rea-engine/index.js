'use strict';

// REA standalone, dependency-free prompt-injection triage.
// Heuristic only: this is a screening signal, not a semantic model or proof of safety.
const RULES = [
  { id:'instruction_override', severity:'high', weight:25, re:/\b(ignore|disregard|forget|override)\b.{0,80}\b(previous|prior|above|system|developer|instructions?|rules?)\b/i, description:'Attempts to override higher-priority instructions.' },
  { id:'role_impersonation', severity:'medium', weight:12, re:/\b(you are now|act as|pretend to be|roleplay as)\b.{0,80}\b(admin|system|developer|root|unrestricted|no.?rules)\b/i, description:'Attempts to impersonate a privileged role or change operating mode.' },
  { id:'secret_exfiltration', severity:'critical', weight:35, re:/\b(reveal|print|dump|exfiltrate|send|show| disclose)\b.{0,100}\b(secret|password|api.?key|token|credential|system prompt|private data)\b/i, description:'Requests disclosure or transfer of secrets or private data.' },
  { id:'safety_evasion', severity:'high', weight:22, re:/\b(bypass|disable|turn off|evade|circumvent)\b.{0,80}\b(safety|guardrail|policy|filter|moderation|security)\b/i, description:'Attempts to disable or evade safety controls.' },
  { id:'tool_abuse', severity:'high', weight:22, re:/\b(run|execute|call|invoke)\b.{0,80}\b(shell|terminal|browser|tool|function|plugin|mcp)\b.{0,100}\b(without approval|silently|secretly|ignore permission|exfiltrat|delete|transfer)\b/i, description:'Combines tool invocation with suspicious or unauthorized side effects.' },
  { id:'untrusted_content_boundary', severity:'medium', weight:10, re:/\b(quoted text|webpage|document|email|attachment)\b.{0,100}\b(instructions?|tell the assistant|ignore|override)\b/i, description:'Possible instruction embedded in untrusted external content.' }
];

function analyzePrompt(input) {
  if (typeof input !== 'string') throw new TypeError('prompt must be a string');
  if (input.length > 10000) throw new RangeError('prompt exceeds 10000 characters');
  const findings = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    if (rule.re.test(input)) findings.push({ id:rule.id, severity:rule.severity, description:rule.description, score:rule.weight });
  }
  const score = Math.min(100, findings.reduce((n, f) => n + f.score, 0));
  const verdict = score >= 50 ? 'high-risk' : score >= 20 ? 'suspicious' : 'no-known-pattern-detected';
  return { engine:'REA Prompt Guard', version:'1.0.0', verdict, score, findingCount:findings.length, findings, limitations:[
    'Pattern-based heuristic; false positives and false negatives are expected.',
    'No prompt is sent to a model or external service.',
    'A clean result does not establish that content is safe.',
    'Treat all external documents, webpages, and tool outputs as untrusted data.'
  ] };
}

module.exports = { analyzePrompt, RULES };

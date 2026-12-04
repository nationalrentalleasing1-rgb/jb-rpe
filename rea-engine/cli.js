#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { analyzePrompt } = require('./index');

function usage() {
  console.error('REA standalone CLI');
  console.error('  node rea-engine/cli.js inspect-text "text to inspect"');
  console.error('  node rea-engine/cli.js inspect-file <path>');
  process.exitCode = 2;
}
try {
  const [command, value] = process.argv.slice(2);
  let input;
  if (command === 'inspect-text' && value) input = process.argv.slice(3).join(' ') || value;
  else if (command === 'inspect-file' && value) {
    const target = path.resolve(value);
    if (!fs.statSync(target).isFile()) throw new Error('Input must be a regular file');
    input = fs.readFileSync(target, 'utf8');
  } else { usage(); process.exit(); }
  process.stdout.write(JSON.stringify(analyzePrompt(input), null, 2) + '\n');
} catch (error) {
  console.error('REA CLI error:', error.message);
  process.exitCode = 1;
}

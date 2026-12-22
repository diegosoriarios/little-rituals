#!/usr/bin/env node
// Validates a candidate batch and appends accepted entries to the library.
//
// Usage:
//   node scripts/library-import.mjs content/candidates/<batch>.json [--dry-run]

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatCoverageReport,
  validateLibrary,
} from './library-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIBRARY_PATH = resolve(ROOT, 'content/library-ideas.json');
const RETIRED_PATH = resolve(ROOT, 'content/library-retired.json');

const rawArgs = process.argv.slice(2);
const dryRun = rawArgs.includes('--dry-run');
const files = rawArgs.filter((arg) => arg !== '--dry-run');

if (files.length !== 1) {
  console.error('Usage: npm run library:import -- content/candidates/<batch>.json [--dry-run]');
  process.exit(1);
}

const library = JSON.parse(readFileSync(LIBRARY_PATH, 'utf8'));

let retired = [];
try {
  retired = JSON.parse(readFileSync(RETIRED_PATH, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw error;
  }
}

let candidates;
try {
  candidates = JSON.parse(readFileSync(resolve(ROOT, files[0]), 'utf8'));
} catch (error) {
  console.error(`Could not read candidate batch ${files[0]}: ${error.message}`);
  process.exit(1);
}

if (!Array.isArray(candidates) || candidates.length === 0) {
  console.error('Candidate batch must be a non-empty JSON array.');
  process.exit(1);
}

const combined = [...library, ...candidates];
const { errors, warnings, coverage, similarity } = validateLibrary(combined, retired);

if (errors.length > 0) {
  console.error('Import rejected:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(formatCoverageReport(combined, coverage));
console.log('\nSimilarity checks:');
if (similarity.errors.length === 0 && similarity.warnings.length === 0) {
  console.log('  pass');
} else {
  console.log(`  ${similarity.errors.length} error(s), ${similarity.warnings.length} warning(s)`);
}

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(`  - ${warning}`);
  }
}

if (dryRun) {
  console.log(`\nDry run: ${candidates.length} candidate(s) would be appended (total ${combined.length}).`);
  process.exit(0);
}

writeFileSync(LIBRARY_PATH, `${JSON.stringify(combined, null, 2)}\n`, 'utf8');
console.log(`\nAppended ${candidates.length} idea(s); library now has ${combined.length}.`);
console.log('Next: npm run library:check && npm run library:build');

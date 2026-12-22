#!/usr/bin/env node
// Reports duplicate clusters, archetype/setting/flag coverage, and warnings.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  coverageWarnings,
  formatCoverageReport,
  validateLibrary,
} from './library-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ideas = JSON.parse(readFileSync(resolve(ROOT, 'content/library-ideas.json'), 'utf8'));
const retiredPath = resolve(ROOT, 'content/library-retired.json');
let retired = [];

try {
  retired = JSON.parse(readFileSync(retiredPath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw error;
  }
}

const { coverage, similarity } = validateLibrary(ideas, retired);
const warnings = coverageWarnings(coverage);

console.log(formatCoverageReport(ideas, coverage));

console.log('\nSimilarity clusters (highest first):');
if (similarity.matches.length === 0) {
  console.log('  none above threshold');
} else {
  for (const match of similarity.matches.slice(0, 15)) {
    console.log(
      `  ${match.score.toFixed(2)} · #${match.left} ↔ #${match.right}\n` +
        `      #${match.left}: ${match.leftText}\n` +
        `      #${match.right}: ${match.rightText}`,
    );
  }
}

if (warnings.length > 0) {
  console.log('\nCoverage warnings:');
  for (const warning of warnings) {
    console.log(`  - ${warning}`);
  }
}

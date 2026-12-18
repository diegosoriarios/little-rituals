#!/usr/bin/env node
// Validates content/library-ideas.json and generates a seed migration.
//
// Usage:
//   node scripts/library-seed.mjs            # validate + coverage report
//   node scripts/library-seed.mjs --check    # same
//   node scripts/library-seed.mjs --build    # validate, then write a migration
//
// The JSON file is the authoring source of truth. Runtime generation reads from
// public.library_tasks, so changes are applied via the generated SQL migration.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeIdeaSimilarity } from './library-similarity.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_PATH = resolve(ROOT, 'content/library-ideas.json');
const RETIRED_PATH = resolve(ROOT, 'content/library-retired.json');
const MIGRATIONS_DIR = resolve(ROOT, 'supabase/migrations');

const INTENSITY_TIERS = ['funny', 'cute', 'sexy', 'verySexy'];
const ACT_TAGS = [
  'humor',
  'words',
  'play',
  'notes',
  'quality_time',
  'touch',
  'dance',
  'romance',
  'kissing',
  'intimacy',
];
// Immutable global safety floor (ADR-003) — never allowed in content.
const FLOOR_TAGS = ['public', 'photos'];
const MAX_TEXT_LENGTH = 500;

// Soft targets that produce warnings (not hard failures) in the coverage report.
const TARGETS = {
  total: 40,
  perTier: 10,
  distinctPrimaryTagsPerTier: 4,
};

const args = new Set(process.argv.slice(2));
const shouldBuild = args.has('--build');
const unknownArgs = [...args].filter((arg) => arg !== '--build' && arg !== '--check');

if (unknownArgs.length > 0) {
  console.error(`Unknown argument(s): ${unknownArgs.join(', ')}`);
  process.exit(1);
}

const errors = [];
const warnings = [];

function normaliseText(text) {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function loadIdeas() {
  let raw;

  try {
    raw = readFileSync(CONTENT_PATH, 'utf8');
  } catch (error) {
    console.error(`Could not read ${CONTENT_PATH}: ${error.message}`);
    process.exit(1);
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error(`Invalid JSON in ${CONTENT_PATH}: ${error.message}`);
    process.exit(1);
  }
}

function loadRetired() {
  let raw;

  try {
    raw = readFileSync(RETIRED_PATH, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    console.error(`Could not read ${RETIRED_PATH}: ${error.message}`);
    process.exit(1);
  }

  let parsed;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.error(`Invalid JSON in ${RETIRED_PATH}: ${error.message}`);
    process.exit(1);
  }

  if (!Array.isArray(parsed)) {
    console.error(`${RETIRED_PATH} must contain a JSON array.`);
    process.exit(1);
  }

  return parsed;
}

const ideas = loadIdeas();
const retiredTexts = loadRetired();

if (!Array.isArray(ideas)) {
  console.error(`${CONTENT_PATH} must contain a JSON array.`);
  process.exit(1);
}

const seenTexts = new Map();
const retiredNormalised = new Map();
const allowedKeys = new Set(['text', 'intensity', 'primaryActTag', 'actTags']);

retiredTexts.forEach((text, index) => {
  const label = `retired entry ${index + 1}`;

  if (typeof text !== 'string' || text.trim().length === 0) {
    errors.push(`${label}: must be a non-empty string`);
    return;
  }

  const normalised = normaliseText(text);

  if (retiredNormalised.has(normalised)) {
    errors.push(
      `${label}: duplicate retired text (first seen at retired entry ${retiredNormalised.get(normalised) + 1})`,
    );
  } else {
    retiredNormalised.set(normalised, index);
  }
});

ideas.forEach((idea, index) => {
  const label = `entry ${index + 1}`;

  if (idea === null || typeof idea !== 'object' || Array.isArray(idea)) {
    errors.push(`${label}: must be an object`);
    return;
  }

  const extraKeys = Object.keys(idea).filter((key) => !allowedKeys.has(key));
  if (extraKeys.length > 0) {
    errors.push(`${label}: unexpected field(s): ${extraKeys.join(', ')}`);
  }

  if (typeof idea.text !== 'string') {
    errors.push(`${label}: "text" must be a string`);
  } else {
    const trimmed = idea.text.trim();

    if (trimmed.length < 1 || trimmed.length > MAX_TEXT_LENGTH) {
      errors.push(
        `${label}: "text" must be 1-${MAX_TEXT_LENGTH} characters (got ${trimmed.length})`,
      );
    }

    if (trimmed !== idea.text) {
      warnings.push(`${label}: "text" has leading/trailing whitespace`);
    }

    if (/https?:\/\/|www\.|@[a-z0-9-]+\.[a-z]{2,}|\b\d{7,}\b/i.test(trimmed)) {
      warnings.push(`${label}: "text" looks like it contains a URL, handle, or number`);
    }

    const normalised = normaliseText(idea.text);

    if (seenTexts.has(normalised)) {
      errors.push(
        `${label}: duplicate text (first seen at entry ${seenTexts.get(normalised) + 1})`,
      );
    } else {
      seenTexts.set(normalised, index);
    }

    if (retiredNormalised.has(normalised)) {
      errors.push(`${label}: text is listed in content/library-retired.json`);
    }
  }

  if (!INTENSITY_TIERS.includes(idea.intensity)) {
    errors.push(
      `${label}: "intensity" must be one of ${INTENSITY_TIERS.join(', ')} (got ${JSON.stringify(idea.intensity)})`,
    );
  }

  if (!ACT_TAGS.includes(idea.primaryActTag)) {
    errors.push(
      `${label}: "primaryActTag" must be one of ${ACT_TAGS.join(', ')} (got ${JSON.stringify(idea.primaryActTag)})`,
    );
  }

  if (!Array.isArray(idea.actTags) || idea.actTags.length === 0) {
    errors.push(`${label}: "actTags" must be a non-empty array`);
  } else {
    if (new Set(idea.actTags).size !== idea.actTags.length) {
      errors.push(`${label}: "actTags" contains duplicates`);
    }

    for (const tag of idea.actTags) {
      if (FLOOR_TAGS.includes(tag)) {
        errors.push(`${label}: "actTags" cannot include safety-floor tag "${tag}"`);
      } else if (!ACT_TAGS.includes(tag)) {
        errors.push(`${label}: unknown actTag ${JSON.stringify(tag)}`);
      }
    }

    if (!idea.actTags.includes(idea.primaryActTag)) {
      errors.push(`${label}: "primaryActTag" (${idea.primaryActTag}) must be included in "actTags"`);
    }
  }
});

const similarity = analyzeIdeaSimilarity(ideas);
errors.push(...similarity.errors.map((message) => `similarity: ${message}`));
warnings.push(...similarity.warnings.map((message) => `similarity: ${message}`));

if (ideas.length === 0) {
  errors.push('No ideas found.');
}

// ------------------------------------------------------------- coverage report

const tierCounts = Object.fromEntries(INTENSITY_TIERS.map((tier) => [tier, 0]));
const tierPrimaryTags = Object.fromEntries(
  INTENSITY_TIERS.map((tier) => [tier, new Set()]),
);
const tierTagCounts = Object.fromEntries(
  INTENSITY_TIERS.map((tier) => [tier, Object.fromEntries(ACT_TAGS.map((tag) => [tag, 0]))]),
);
const tagCounts = Object.fromEntries(ACT_TAGS.map((tag) => [tag, 0]));

for (const idea of ideas) {
  if (!INTENSITY_TIERS.includes(idea?.intensity)) {
    continue;
  }

  tierCounts[idea.intensity] += 1;

  if (idea.primaryActTag) {
    tierPrimaryTags[idea.intensity].add(idea.primaryActTag);
  }

  if (Array.isArray(idea.actTags)) {
    for (const tag of new Set(idea.actTags)) {
      if (tagCounts[tag] !== undefined) {
        tagCounts[tag] += 1;
        tierTagCounts[idea.intensity][tag] += 1;
      }
    }
  }
}

console.log(`Ideas: ${ideas.length} (${CONTENT_PATH})`);
console.log(`Retired ideas: ${retiredTexts.length} (${RETIRED_PATH})`);
console.log('\nSimilarity checks:');
if (similarity.errors.length === 0 && similarity.warnings.length === 0) {
  console.log('  pass (no similar ideas above thresholds)');
} else {
  console.log(
    `  ${similarity.errors.length} error(s), ${similarity.warnings.length} warning(s)`,
  );
}
console.log('\nBy intensity tier:');
console.log('  tier       count  distinct primary tags');
for (const tier of INTENSITY_TIERS) {
  const distinct = [...tierPrimaryTags[tier]].sort();
  console.log(
    `  ${tier.padEnd(10)} ${String(tierCounts[tier]).padStart(5)}  ${distinct.join(', ') || '(none)'}`,
  );

  if (tierCounts[tier] < TARGETS.perTier) {
    warnings.push(`tier "${tier}" has ${tierCounts[tier]} ideas (target >= ${TARGETS.perTier})`);
  }

  if (tierPrimaryTags[tier].size < TARGETS.distinctPrimaryTagsPerTier) {
    warnings.push(
      `tier "${tier}" has ${tierPrimaryTags[tier].size} distinct primary tags ` +
        `(target >= ${TARGETS.distinctPrimaryTagsPerTier})`,
    );
  }
}

if (ideas.length < TARGETS.total) {
  warnings.push(`total ideas: ${ideas.length} (target >= ${TARGETS.total})`);
}

console.log('\nBy act tag (entries carrying the tag):');
for (const tag of ACT_TAGS) {
  const perTier = INTENSITY_TIERS.map(
    (tier) => `${tier}:${tierTagCounts[tier][tag]}`,
  ).join(' ');
  console.log(`  ${tag.padEnd(13)} ${String(tagCounts[tag]).padStart(3)}  (${perTier})`);

  if (tagCounts[tag] === 0) {
    warnings.push(`act tag "${tag}" is not used by any idea`);
  }
}

// ------------------------------------------------------------------- results

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(`  - ${warning}`);
  }
}

if (errors.length > 0) {
  console.error('\nValidation errors:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log('\nValidation passed.');

// --------------------------------------------------------------- SQL generation

function sqlString(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlTextArray(tags) {
  return `array[${tags.map(sqlString).join(', ')}]::text[]`;
}

function buildMigration(entries, retiredEntries) {
  const lines = [];
  lines.push('-- Generated by scripts/library-seed.mjs from content/library-ideas.json.');
  lines.push('-- Do not edit by hand; update the JSON file and run `npm run library:build`.');
  lines.push('--');
  lines.push(`-- Ideas in this batch: ${entries.length}`);
  lines.push(
    `-- By tier: ${INTENSITY_TIERS.map((tier) => `${tier}=${tierCounts[tier]}`).join(', ')}`,
  );
  lines.push(`-- Retired ideas deactivated: ${retiredEntries.length}`);
  lines.push('--');
  lines.push('-- Inserts are idempotent on normalised text so re-running is safe and');
  lines.push('-- prompts already created by earlier migrations are left untouched.');
  lines.push('');

  if (retiredEntries.length > 0) {
    lines.push(
      '-- Deactivate retired prompts so they are no longer served from the library.',
    );
    lines.push('update public.library_tasks');
    lines.push('set active = false');
    lines.push('where active');
    lines.push('  and lower(btrim(text)) in (');
    retiredEntries.forEach((text, index) => {
      const suffix = index === retiredEntries.length - 1 ? '' : ',';
      lines.push(`    lower(btrim(${sqlString(text.trim().replace(/\s+/g, ' '))}))${suffix}`);
    });
    lines.push('  );');
    lines.push('');
  }

  for (const idea of entries) {
    const text = idea.text.trim().replace(/\s+/g, ' ');
    const tagList = sqlTextArray(idea.actTags);

    lines.push(
      `insert into public.library_tasks (text, intensity, primary_act_tag, act_tags)\n` +
        `select ${sqlString(text)}, ${sqlString(idea.intensity)}::public.intensity_tier, ` +
        `${sqlString(idea.primaryActTag)}, ${tagList}\n` +
        `where not exists (\n` +
        `  select 1 from public.library_tasks\n` +
        `  where lower(btrim(text)) = lower(btrim(${sqlString(text)}))\n` +
        `);`,
    );
    lines.push('');
  }

  return `${lines.join('\n')}`;
}

function timestampSlug(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

if (shouldBuild) {
  const existingTimestamps = new Set();

  try {
    const { readdirSync } = await import('node:fs');
    for (const file of readdirSync(MIGRATIONS_DIR)) {
      const match = /^(\d{14})_/.exec(file);
      if (match) {
        existingTimestamps.add(match[1]);
      }
    }
  } catch {
    // Migrations dir may not exist in a fresh checkout; mkdir below handles it.
  }

  let timestamp = timestampSlug(new Date());

  // If a migration with this timestamp already exists (e.g. rebuilding in the
  // same second), bump it until it sorts after everything else.
  const latest = [...existingTimestamps].sort().at(-1);
  if (latest && timestamp <= latest) {
    const next = BigInt(latest) + 1n;
    timestamp = next.toString().padStart(14, '0');
  }

  const fileName = `${timestamp}_library_seed_ideas.sql`;
  const outputPath = resolve(MIGRATIONS_DIR, fileName);

  mkdirSync(MIGRATIONS_DIR, { recursive: true });
  writeFileSync(outputPath, buildMigration(ideas, retiredTexts), 'utf8');

  console.log(`\nWrote migration: supabase/migrations/${fileName}`);
  console.log('Apply it with `npx supabase db push --remote` (or paste into the SQL editor).');
}

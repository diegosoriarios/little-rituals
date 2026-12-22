// Shared validation rules and coverage maths for the curated library.

import { analyzeIdeaSimilarity } from './library-similarity.mjs';

export const INTENSITY_TIERS = ['funny', 'cute', 'sexy', 'verySexy'];
export const ACT_TAGS = [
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
export const FLOOR_TAGS = ['public', 'photos'];
export const ARCHETYPES = [
  'async-message',
  'solo-prep',
  'together-home',
  'out-and-about',
  'conversation',
  'game',
  'tease',
  'sensory',
  'roleplay',
  'memory',
  'fantasy',
  'praise',
  'touch',
  'surprise',
  'challenge',
  'care',
];
export const SETTINGS = ['private', 'semi-private', 'public-safe'];
export const FLAGS = ['nudity', 'flashing', 'recording_photos'];
export const MAX_TEXT_LENGTH = 500;

// Soft targets that produce warnings (not hard failures) in coverage reports.
export const TARGETS = {
  total: 80,
  perTier: 20,
  distinctPrimaryTagsPerTier: 4,
  maxArchetypeSharePerTier: 0.25,
};

// Conservative term screen for prompts that happen in public / semi-public.
export const PUBLIC_UNSAFE_PATTERN =
  /\b(naked|nude|nudity|topless|bottomless|undress\w*|strip\w*|flash\w*|expose\w*|exposed|genital\w*|orgasm\w*|moan\w*|masturbat\w*|intercourse|penetrat\w*|sex|sexual act|camera|video\w*|record\w*|photo\w*|selfie|bystander\w*|stranger\w*)\b/i;

export const ALLOWED_KEYS = new Set([
  'text',
  'intensity',
  'primaryActTag',
  'actTags',
  'archetype',
  'setting',
  'explicit',
  'flags',
]);

export function normaliseText(text) {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normaliseRetired(retiredTexts) {
  const map = new Map();
  retiredTexts.forEach((text, index) => {
    if (typeof text === 'string' && text.trim().length > 0) {
      map.set(normaliseText(text), index);
    }
  });
  return map;
}

export function validateLibrary(ideas, retiredTexts = []) {
  const errors = [];
  const warnings = [];
  const seenTexts = new Map();
  const retiredNormalised = normaliseRetired(retiredTexts);

  if (!Array.isArray(ideas)) {
    return { errors: ['Library must be a JSON array.'], warnings, coverage: null };
  }

  retiredTexts.forEach((text, index) => {
    if (typeof text !== 'string' || text.trim().length === 0) {
      errors.push(`retired entry ${index + 1}: must be a non-empty string`);
    }
  });

  ideas.forEach((idea, index) => {
    validateIdea(idea, index, errors, warnings, seenTexts, retiredNormalised);
  });

  if (ideas.length === 0) {
    errors.push('No ideas found.');
  }

  const similarity = analyzeIdeaSimilarity(ideas);
  errors.push(...similarity.errors.map((message) => `similarity: ${message}`));
  warnings.push(...similarity.warnings.map((message) => `similarity: ${message}`));

  const coverage = computeCoverage(ideas);
  warnings.push(...coverageWarnings(coverage));

  return { errors, warnings, coverage, similarity };
}

export function validateIdea(idea, index, errors, warnings, seenTexts, retiredNormalised) {
  const label = `entry ${index + 1}`;

  if (idea === null || typeof idea !== 'object' || Array.isArray(idea)) {
    errors.push(`${label}: must be an object`);
    return;
  }

  const extraKeys = Object.keys(idea).filter((key) => !ALLOWED_KEYS.has(key));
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

    if (retiredNormalised?.has(normalised)) {
      errors.push(`${label}: text is listed in content/library-retired.json`);
    }
  }

  const setting = idea.setting ?? 'private';
  const explicit = idea.explicit ?? false;
  const flags = idea.flags ?? [];

  if (!INTENSITY_TIERS.includes(idea.intensity)) {
    errors.push(
      `${label}: "intensity" must be one of ${INTENSITY_TIERS.join(', ')} (got ${JSON.stringify(idea.intensity)})`,
    );
  }

  if (!ARCHETYPES.includes(idea.archetype)) {
    errors.push(
      `${label}: "archetype" must be one of ${ARCHETYPES.join(', ')} (got ${JSON.stringify(idea.archetype)})`,
    );
  }

  if (!SETTINGS.includes(setting)) {
    errors.push(
      `${label}: "setting" must be one of ${SETTINGS.join(', ')} (got ${JSON.stringify(setting)})`,
    );
  }

  if (typeof explicit !== 'boolean') {
    errors.push(`${label}: "explicit" must be a boolean`);
  }

  if (!Array.isArray(flags)) {
    errors.push(`${label}: "flags" must be an array`);
  } else {
    if (new Set(flags).size !== flags.length) {
      errors.push(`${label}: "flags" contains duplicates`);
    }

    for (const flag of flags) {
      if (!FLAGS.includes(flag)) {
        errors.push(`${label}: unknown flag ${JSON.stringify(flag)}`);
      }
    }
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

  // Explicit / flags constraints.
  if (explicit === true) {
    if (idea.intensity !== 'verySexy') {
      errors.push(`${label}: "explicit" is only allowed in verySexy`);
    }

    if (setting !== 'private') {
      errors.push(`${label}: "explicit" prompts must have setting "private"`);
    }
  }

  if (Array.isArray(flags) && flags.length > 0) {
    if (explicit !== true) {
      errors.push(`${label}: "flags" require "explicit": true`);
    }

    if (idea.intensity !== 'verySexy') {
      errors.push(`${label}: "flags" are only allowed in verySexy`);
    }

    if (setting !== 'private') {
      errors.push(`${label}: flagged prompts must have setting "private"`);
    }
  }

  if (setting === 'public-safe' || setting === 'semi-private') {
    if (idea.intensity === 'verySexy') {
      errors.push(`${label}: ${setting} prompts cannot be verySexy`);
    }

    if (typeof idea.text === 'string' && PUBLIC_UNSAFE_PATTERN.test(idea.text)) {
      errors.push(
        `${label}: ${setting} prompt contains a term not allowed in public/semi-private settings`,
      );
    }
  }
}

export function computeCoverage(ideas) {
  const validIdeas = ideas.filter(
    (idea) => idea && typeof idea === 'object' && INTENSITY_TIERS.includes(idea.intensity),
  );
  const tierCounts = Object.fromEntries(INTENSITY_TIERS.map((tier) => [tier, 0]));
  const tierPrimaryTags = Object.fromEntries(
    INTENSITY_TIERS.map((tier) => [tier, new Set()]),
  );
  const tierArchetypes = Object.fromEntries(
    INTENSITY_TIERS.map((tier) => [tier, new Map()]),
  );
  const tierSettings = Object.fromEntries(
    INTENSITY_TIERS.map((tier) => [tier, Object.fromEntries(SETTINGS.map((s) => [s, 0]))]),
  );
  const tierTagCounts = Object.fromEntries(
    INTENSITY_TIERS.map((tier) => [
      tier,
      Object.fromEntries(ACT_TAGS.map((tag) => [tag, 0])),
    ]),
  );
  const tierFlagCounts = Object.fromEntries(
    INTENSITY_TIERS.map((tier) => [
      tier,
      { explicit: 0, ...Object.fromEntries(FLAGS.map((flag) => [flag, 0])) },
    ]),
  );
  const tagCounts = Object.fromEntries(ACT_TAGS.map((tag) => [tag, 0]));
  const settingCounts = Object.fromEntries(SETTINGS.map((setting) => [setting, 0]));
  const archetypeCounts = Object.fromEntries(ARCHETYPES.map((a) => [a, 0]));
  const flagCounts = { explicit: 0, ...Object.fromEntries(FLAGS.map((flag) => [flag, 0])) };

  for (const idea of validIdeas) {
    const tier = idea.intensity;
    const setting = SETTINGS.includes(idea.setting) ? idea.setting : 'private';
    const flags = Array.isArray(idea.flags) ? idea.flags : [];

    tierCounts[tier] += 1;
    settingCounts[setting] += 1;
    tierSettings[tier][setting] += 1;

    if (idea.primaryActTag) {
      tierPrimaryTags[tier].add(idea.primaryActTag);
    }

    if (ARCHETYPES.includes(idea.archetype)) {
      archetypeCounts[idea.archetype] += 1;
      tierArchetypes[tier].set(
        idea.archetype,
        (tierArchetypes[tier].get(idea.archetype) ?? 0) + 1,
      );
    }

    if (idea.explicit === true) {
      tierFlagCounts[tier].explicit += 1;
      flagCounts.explicit += 1;
    }

    for (const flag of new Set(flags)) {
      if (tierFlagCounts[tier][flag] !== undefined) {
        tierFlagCounts[tier][flag] += 1;
        flagCounts[flag] += 1;
      }
    }

    if (Array.isArray(idea.actTags)) {
      for (const tag of new Set(idea.actTags)) {
        if (tagCounts[tag] !== undefined) {
          tagCounts[tag] += 1;
          tierTagCounts[tier][tag] += 1;
        }
      }
    }
  }

  return {
    total: validIdeas.length,
    tierCounts,
    tierPrimaryTags,
    tierArchetypes,
    tierSettings,
    tierTagCounts,
    tierFlagCounts,
    tagCounts,
    settingCounts,
    archetypeCounts,
    flagCounts,
  };
}

export function coverageWarnings(coverage) {
  if (!coverage) {
    return [];
  }

  const warnings = [];

  if (coverage.total < TARGETS.total) {
    warnings.push(`total ideas: ${coverage.total} (target >= ${TARGETS.total})`);
  }

  for (const tier of INTENSITY_TIERS) {
    const count = coverage.tierCounts[tier];

    if (count < TARGETS.perTier) {
      warnings.push(`tier "${tier}" has ${count} ideas (target >= ${TARGETS.perTier})`);
    }

    if (coverage.tierPrimaryTags[tier].size < TARGETS.distinctPrimaryTagsPerTier) {
      warnings.push(
        `tier "${tier}" has ${coverage.tierPrimaryTags[tier].size} distinct primary tags ` +
          `(target >= ${TARGETS.distinctPrimaryTagsPerTier})`,
      );
    }

    if (count >= 10) {
      for (const [archetype, archetypeCount] of coverage.tierArchetypes[tier]) {
        const share = archetypeCount / count;

        if (share > TARGETS.maxArchetypeSharePerTier) {
          warnings.push(
            `tier "${tier}" is ${Math.round(share * 100)}% "${archetype}" ` +
              `(target <= ${Math.round(TARGETS.maxArchetypeSharePerTier * 100)}%)`,
          );
        }
      }
    }
  }

  for (const tag of ACT_TAGS) {
    if (coverage.tagCounts[tag] === 0) {
      warnings.push(`act tag "${tag}" is not used by any idea`);
    }
  }

  return warnings;
}

export function formatCoverageReport(ideas, coverage) {
  const lines = [];
  lines.push(`Ideas: ${ideas.length}`);
  lines.push('\nBy intensity tier:');
  lines.push('  tier       count  primary tags | archetypes (max share) | private/semi/public | explicit');
  for (const tier of INTENSITY_TIERS) {
    const archetypes = [...coverage.tierArchetypes[tier].entries()].sort((a, b) => b[1] - a[1]);
    const max = archetypes[0];
    const count = coverage.tierCounts[tier];
    const distinct = [...coverage.tierPrimaryTags[tier]].sort().join(', ') || '(none)';
    const settings = coverage.tierSettings[tier];
    lines.push(
      `  ${tier.padEnd(10)} ${String(count).padStart(5)}  ${distinct} | ` +
        `${archetypes.length} archetypes` +
        (max && count > 0 ? ` (top ${max[0]} ${Math.round((max[1] / count) * 100)}%)` : '') +
        ` | ${settings.private}/${settings['semi-private']}/${settings['public-safe']} | ` +
        `${coverage.tierFlagCounts[tier].explicit}`,
    );
  }
  lines.push('\nBy archetype:');
  for (const archetype of ARCHETYPES) {
    const perTier = INTENSITY_TIERS.map(
      (tier) => `${tier}:${coverage.tierArchetypes[tier].get(archetype) ?? 0}`,
    ).join(' ');
    lines.push(`  ${archetype.padEnd(16)} ${String(coverage.archetypeCounts[archetype]).padStart(3)}  (${perTier})`);
  }
  lines.push('\nBy setting:');
  for (const setting of SETTINGS) {
    lines.push(`  ${setting.padEnd(12)} ${coverage.settingCounts[setting]}`);
  }
  lines.push('\nBy flag / explicit:');
  lines.push(`  explicit        ${coverage.flagCounts.explicit}`);
  for (const flag of FLAGS) {
    lines.push(`  ${flag.padEnd(15)} ${coverage.flagCounts[flag]}`);
  }
  lines.push('\nBy act tag:');
  for (const tag of ACT_TAGS) {
    const perTier = INTENSITY_TIERS.map(
      (tier) => `${tier}:${coverage.tierTagCounts[tier][tag]}`,
    ).join(' ');
    lines.push(`  ${tag.padEnd(13)} ${String(coverage.tagCounts[tag]).padStart(3)}  (${perTier})`);
  }
  return lines.join('\n');
}

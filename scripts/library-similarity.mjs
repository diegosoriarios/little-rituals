// Heuristic similarity checks for content/library-ideas.json.
//
// Two layers:
// 1. Thematic action signatures catch entries that share a distinct core action
//    even when they are worded differently.
// 2. A lightweight token overlap score catches close rewording and filler-only
//    variation without any external dependencies.

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'so', 'to', 'of', 'in', 'on', 'at', 'by',
  'for', 'from', 'with', 'into', 'onto', 'over', 'under', 'up', 'down', 'out',
  'off', 'about', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it',
  'its', 'this', 'that', 'these', 'those', 'you', 'your', 'yours', 'they',
  'them', 'their', 'theirs', 'we', 'us', 'our', 'ours', 'each', 'other',
  'partner', 'partners', 'both', 'one', 'two', 'three', 'four', 'five', 'ten',
  'fifteen', 'twenty', 'thirty', 'minute', 'minutes', 'second', 'seconds',
  'time', 'times', 'day', 'days', 'today', 'tonight', 'later', 'before',
  'after', 'while', 'when', 'where', 'what', 'which', 'who', 'how', 'why',
  'that', 'then', 'than', 'just', 'very', 'more', 'most', 'some', 'any', 'all',
  'every', 'again', 'together', 'let', 'lets', 'make', 'makes', 'take', 'takes',
  'have', 'has', 'had', 'do', 'does', 'did', 'can', 'could', 'will', 'would',
  'should', 'may', 'might', 'not', 'no', 'if', 'else', 'also', 'too', 'only',
  'own', 'same', 'such', 'here', 'there', 'now', 'still', 'even', 'ever',
  'never', 'always', 'around', 'through', 'during', 'without', 'within',
  'like', 'find', 'finds', 'found', 'get', 'gets', 'got', 'give', 'gives',
  'giving', 'put', 'puts', 'putting', 'keep', 'keeps', 'keeping', 'use', 'uses',
  'using', 'try', 'tries', 'trying', 'way', 'ways', 'thing', 'things',
]);

const SIGNATURES = [
  {
    id: 'slow-kiss-pace',
    label: 'slow kiss with pace, linger, or permission',
    patterns: [
      /\bkiss/,
      /\b(set the pace|linger|last a little longer|take your time|permission to kiss|slow kiss)\b/,
    ],
  },
  {
    id: 'fantasy-no-pressure',
    label: 'sharing a fantasy with no pressure or expectation',
    patterns: [/\bfantasy\b/, /\b(no pressure|no expectation|not tonight|free pass)\b/],
  },
  {
    id: 'massage-touch-no-goal',
    label: 'slow, unhurried massage or touch with no goal',
    patterns: [
      /\b(massage|rub|unhurried touch)\b/,
      /\b(no goal|no destination|unhurried|relaxing|slow)\b/,
    ],
  },
  {
    id: 'voice-note-persona',
    label: 'voice note performed in a character or narrator style',
    patterns: [/\bvoice note\b/, /\b(style of|commentator|superhero|narrating)\b/],
  },
  {
    id: 'dance-contest',
    label: 'silly dance contest or challenge',
    patterns: [/\b(dance-off|dance move contest|best-worst|challenge .*dance)\b/],
  },
  {
    id: 'flirty-note-or-text',
    label: 'flirty note or text hinting at the evening',
    patterns: [/\bflirty (text|note)\b/],
  },
  {
    id: 'whisper-attraction',
    label: 'whispering what you find attractive or irresistible',
    patterns: [/\bwhisper\b/, /\b(attractive|irresistible|find attractive|find irresistible)\b/],
  },
  {
    id: 'note-left-to-find',
    label: 'hiding or leaving a note where your partner will find it',
    patterns: [/\b(\w+ )?note\b/, /\b(find it|find them|find\b)/, /\b(leave|hide)\b/],
  },
  {
    id: 'attracted-or-connected-moment',
    label: 'telling your partner about a moment you felt attracted or connected',
    patterns: [/\b(moment|memory)\b/, /\b(attracted|deeply connected)\b/],
  },
];

const WARNING_THRESHOLD = 0.48;
const ERROR_THRESHOLD = 0.55;

function stem(word) {
  let result = word;

  if (result.length > 4 && result.endsWith('ies')) {
    result = `${result.slice(0, -3)}y`;
  } else if (result.length > 4 && result.endsWith('ing')) {
    result = result.slice(0, -3);
  } else if (result.length > 4 && result.endsWith('ed')) {
    result = result.slice(0, -2);
  } else if (result.length > 3 && result.endsWith('es')) {
    result = result.slice(0, -2);
  } else if (
    result.length > 3 &&
    result.endsWith('s') &&
    !result.endsWith('ss')
  ) {
    result = result.slice(0, -1);
  }

  if (result.length > 4 && result.endsWith('e')) {
    result = result.slice(0, -1);
  }

  return result;
}

export function extractTokens(text) {
  const words = text
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);

  const tokens = [];

  for (const word of words) {
    if (STOP_WORDS.has(word)) {
      continue;
    }

    const stemmed = stem(word);

    if (stemmed.length > 1) {
      tokens.push(stemmed);
    }
  }

  return tokens;
}

function setStats(leftTokens, rightTokens) {
  const left = new Set(leftTokens);
  const right = new Set(rightTokens);
  const shared = [...left].filter((token) => right.has(token));
  const union = new Set([...left, ...right]);
  const jaccard = union.size === 0 ? 0 : shared.length / union.size;
  const overlap =
    Math.min(left.size, right.size) === 0
      ? 0
      : shared.length / Math.min(left.size, right.size);
  const dice =
    left.size + right.size === 0
      ? 0
      : (2 * shared.length) / (left.size + right.size);
  const score = dice;

  return { score, jaccard, overlap, shared };
}

export function analyzeIdeaSimilarity(ideas) {
  const warnings = [];
  const errors = [];
  const matches = [];
  const signaturesById = new Map(
    SIGNATURES.map((signature) => [signature.id, []]),
  );
  const tokenSets = ideas.map((idea) =>
    extractTokens(typeof idea?.text === 'string' ? idea.text : ''),
  );

  ideas.forEach((idea, index) => {
    const text = typeof idea?.text === 'string' ? idea.text.toLowerCase() : '';

    for (const signature of SIGNATURES) {
      if (signature.patterns.every((pattern) => pattern.test(text))) {
        signaturesById.get(signature.id).push({ index, text: idea.text });
      }
    }
  });

  for (const signature of SIGNATURES) {
    const entries = signaturesById.get(signature.id);

    if (entries.length < 2) {
      continue;
    }

    errors.push(
      `similar ideas share "${signature.label}" (${signature.id}): ` +
        entries.map((entry) => `entry ${entry.index + 1}`).join(', '),
    );
  }

  for (let left = 0; left < ideas.length; left += 1) {
    for (let right = left + 1; right < ideas.length; right += 1) {
      const stats = setStats(tokenSets[left], tokenSets[right]);

      if (stats.score < WARNING_THRESHOLD) {
        continue;
      }

      const match = {
        left: left + 1,
        right: right + 1,
        leftText: ideas[left].text,
        rightText: ideas[right].text,
        ...stats,
      };
      matches.push(match);

      const summary =
        `entries ${match.left} and ${match.right} look similar ` +
        `(score ${match.score.toFixed(2)}, shared: ${match.shared.join(', ') || 'none'})`;

      if (stats.score >= ERROR_THRESHOLD) {
        errors.push(summary);
      } else {
        warnings.push(summary);
      }
    }
  }

  matches.sort((a, b) => b.score - a.score);

  return { errors, warnings, matches };
}

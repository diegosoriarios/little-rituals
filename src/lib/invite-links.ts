import { isValidInviteCode, sanitizeInviteCode } from './validation';

const CANONICAL_WEB_URL = 'https://little-rituals.diegosrios.com';
const INVITE_PATH = 'onboarding/pair';

function normalizeBaseUrl(value: string | undefined | null): string | null {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  const match = trimmed.match(/^(https?):\/\/([^/?#\s]+)(?:[/?#].*)?$/i);

  if (!match) {
    return null;
  }

  return `${match[1].toLowerCase()}://${match[2]}`;
}

export function getPublicWebBaseUrl(): string {
  const configured = normalizeBaseUrl(process.env.EXPO_PUBLIC_WEB_URL);

  if (configured) {
    return configured;
  }

  const location = (globalThis as { location?: { origin?: unknown } }).location;
  if (typeof location?.origin === 'string') {
    const currentOrigin = normalizeBaseUrl(location.origin);

    if (currentOrigin) {
      return currentOrigin;
    }
  }

  return CANONICAL_WEB_URL;
}

export function buildInviteLink(code: string, baseUrl = getPublicWebBaseUrl()): string {
  const normalizedCode = sanitizeInviteCode(code);

  if (!isValidInviteCode(normalizedCode)) {
    throw new Error('Cannot build an invite link without a valid code.');
  }

  const normalizedBaseUrl = normalizeBaseUrl(baseUrl) ?? CANONICAL_WEB_URL;
  return `${normalizedBaseUrl}/${INVITE_PATH}?code=${encodeURIComponent(normalizedCode)}`;
}

function decodeQueryValue(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return '';
  }
}

function readQueryParam(url: string, name: string): string | null {
  const withoutFragment = url.split('#', 1)[0] ?? '';
  const queryIndex = withoutFragment.indexOf('?');

  if (queryIndex < 0) {
    return null;
  }

  const query = withoutFragment.slice(queryIndex + 1);
  for (const pair of query.split('&')) {
    const equalsIndex = pair.indexOf('=');
    const key = decodeQueryValue(equalsIndex >= 0 ? pair.slice(0, equalsIndex) : pair);

    if (key === name) {
      return decodeQueryValue(equalsIndex >= 0 ? pair.slice(equalsIndex + 1) : '');
    }
  }

  return null;
}

function rawPath(url: string): string {
  const withoutFragment = url.split('#', 1)[0] ?? '';
  const withoutQuery = withoutFragment.split('?', 1)[0] ?? '';
  const schemeMatch = withoutQuery.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/);

  if (!schemeMatch) {
    return withoutQuery;
  }

  const scheme = schemeMatch[1].toLowerCase();
  const remainder = schemeMatch[2];

  if (scheme === 'http' || scheme === 'https') {
    const slashIndex = remainder.indexOf('/');
    return slashIndex >= 0 ? remainder.slice(slashIndex) : '';
  }

  if (remainder.startsWith('/')) {
    return remainder;
  }

  const slashIndex = remainder.indexOf('/');

  if (slashIndex < 0) {
    return `/${remainder}`;
  }

  const host = remainder.slice(0, slashIndex);
  return `/${host}${remainder.slice(slashIndex)}`;
}

function isInvitePath(url: string): boolean {
  const normalizedPath = rawPath(url).replace(/^\/+|\/+$/g, '');
  return normalizedPath === INVITE_PATH;
}

export function extractInviteCodeFromUrl(url: string | null | undefined): string | null {
  if (!url || !isInvitePath(url)) {
    return null;
  }

  const rawCode = readQueryParam(url, 'code');

  if (!rawCode) {
    return null;
  }

  const code = sanitizeInviteCode(rawCode);
  return isValidInviteCode(code) ? code : null;
}

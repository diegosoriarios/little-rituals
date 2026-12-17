import AsyncStorage from '@react-native-async-storage/async-storage';

import { isValidInviteCode, sanitizeInviteCode } from './validation';

const PENDING_INVITE_KEY = 'little-rituals.pending-invite';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface StoredInvite {
  code: string;
  savedAt: number;
}

export async function savePendingInvite(code: string): Promise<void> {
  const normalized = sanitizeInviteCode(code);

  if (!isValidInviteCode(normalized)) {
    return;
  }

  const stored: StoredInvite = { code: normalized, savedAt: Date.now() };
  await AsyncStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(stored));
}

export async function readPendingInvite(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_INVITE_KEY);

    if (!raw) {
      return null;
    }

    const stored = JSON.parse(raw) as Partial<StoredInvite>;

    if (
      typeof stored.code !== 'string' ||
      typeof stored.savedAt !== 'number' ||
      Date.now() - stored.savedAt > MAX_AGE_MS
    ) {
      await clearPendingInvite();
      return null;
    }

    const code = sanitizeInviteCode(stored.code);
    return isValidInviteCode(code) ? code : null;
  } catch {
    return null;
  }
}

export async function clearPendingInvite(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // A stale pending invite is harmless; the server still validates the code.
  }
}

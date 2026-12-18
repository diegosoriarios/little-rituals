import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from './supabase';

const MAX_REMEMBERED = 200;
const remembered = new Set<string>();
let globalHandlersInstalled = false;

function describeError(error: unknown): { message: string; stack: string | null } {
  if (error instanceof Error) {
    return {
      message: error.message || error.name || 'Unknown error',
      stack: error.stack ?? null,
    };
  }

  if (typeof error === 'string') {
    return { message: error, stack: null };
  }

  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; stack?: unknown };

    if (typeof record.message === 'string') {
      return {
        message: record.message,
        stack: typeof record.stack === 'string' ? record.stack : null,
      };
    }
  }

  try {
    return { message: JSON.stringify(error), stack: null };
  } catch {
    return { message: String(error), stack: null };
  }
}

function currentWebRoute(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }

  return `${window.location.pathname}${window.location.search}`;
}

// Fire-and-forget error reporter. Never throws and de-duplicates repeated
// messages within a session so a render loop cannot flood the log table.
export function logClientError(error: unknown, extra?: Record<string, unknown>): void {
  try {
    const { message, stack } = describeError(error);
    const key = message.slice(0, 200);

    if (remembered.has(key) || remembered.size >= MAX_REMEMBERED) {
      return;
    }

    remembered.add(key);

    void supabase
      .rpc('log_client_error', {
        p_message: message.slice(0, 2000),
        p_stack: stack ? stack.slice(0, 8000) : null,
        p_context: extra ?? {},
        p_route: currentWebRoute(),
        p_platform: Platform.OS,
        p_app_version: Constants.expoConfig?.version ?? null,
      })
      .then(({ error: logError }) => {
        if (logError) {
          // Logging must stay invisible to the user.
          return;
        }
      });
  } catch {
    // Ignore any failure while reporting an error.
  }
}

export function installGlobalErrorLogging(): void {
  if (globalHandlersInstalled) {
    return;
  }

  globalHandlersInstalled = true;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('error', (event) => {
      logClientError(event.error ?? event.message, { source: 'window.error' });
    });
    window.addEventListener('unhandledrejection', (event) => {
      logClientError(event.reason, { source: 'unhandledrejection' });
    });
    return;
  }

  const globalWithErrorUtils = globalThis as typeof globalThis & {
    ErrorUtils?: {
      getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
  };

  const errorUtils = globalWithErrorUtils.ErrorUtils;

  if (errorUtils?.getGlobalHandler && errorUtils.setGlobalHandler) {
    const previousHandler = errorUtils.getGlobalHandler();

    errorUtils.setGlobalHandler((error, isFatal) => {
      logClientError(error, { source: 'globalHandler', fatal: Boolean(isFatal) });
      previousHandler(error, isFatal);
    });
  }
}

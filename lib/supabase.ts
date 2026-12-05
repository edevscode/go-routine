import 'react-native-url-polyfill/auto';
import { createClient, type Session } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const RETRYABLE_TIMEOUT_MS = 6_500;
const WRITE_TIMEOUT_MS     = 15_000;
const MAX_RETRY_ATTEMPTS   = 3;
const WARMUP_COOLDOWN_MS   = 30_000;
const EXPIRY_BUFFER_MS     = 60_000;

export const SUPABASE_AUTH_STORAGE_KEY = (() => {
  try {
    return `sb-${new globalThis.URL(URL).hostname.split('.')[0]}-auth-token`;
  } catch {
    return '';
  }
})();

let lastWarmupAt = 0;

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (typeof globalThis.URL !== 'undefined' && input instanceof globalThis.URL) {
    return input.toString();
  }
  return (input as Request).url ?? '';
}

function getRequestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof input !== 'string' && 'method' in input && input.method) {
    return input.method.toUpperCase();
  }
  return 'GET';
}

function isSafeToRetry(url: string, method: string): boolean {
  // Idempotent HTTP verbs are always safe to retry on TCP/connect timeout
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || method === 'PUT' || method === 'DELETE') {
    return true;
  }
  // Auth token/session endpoints are safe to retry if the previous attempt timed out
  // before receiving any HTTP response (e.g. dropped TCP SYN on flaky Wi-Fi/Cloudflare).
  if (
    url.includes('/auth/v1/token') ||
    url.includes('/auth/v1/user') ||
    url.includes('/auth/v1/logout')
  ) {
    return true;
  }
  return false;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut && !externalSignal?.aborted) {
      const timeoutErr = new Error('Connection timed out. Please check your Wi-Fi or try mobile data.');
      (timeoutErr as Error & { name: string }).name = 'TimeoutError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Resilient fetch for Supabase on mobile networks:
 * - Prevents 20-30s OkHttp hangs when a single TCP SYN packet drops on flaky Wi-Fi/Cloudflare.
 * - Quickly retries safe/auth requests up to 3 attempts (6.5s timeout each).
 * - Never retries non-idempotent DB/storage writes (uses a single 15s timeout instead).
 */
async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = getRequestUrl(input);
  const method = getRequestMethod(input, init);
  const canRetry = isSafeToRetry(url, method);
  const maxAttempts = canRetry ? MAX_RETRY_ATTEMPTS : 1;
  const timeoutMs = canRetry ? RETRYABLE_TIMEOUT_MS : WRITE_TIMEOUT_MS;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fetchWithTimeout(input, init, timeoutMs);
    } catch (err) {
      lastError = err;
      if (init?.signal?.aborted || attempt >= maxAttempts) {
        throw err;
      }
      // Brief jittered pause before retrying on a fresh socket
      await new Promise((resolve) => setTimeout(resolve, attempt * 200));
    }
  }
  throw lastError;
}

/**
 * Fire-and-forget DNS + TCP + TLS connection warm-up while the user is on the
 * Login/SignUp screen, so the actual Sign In or Google OAuth call reuses a warm socket.
 */
export function warmUpSupabaseConnection(): void {
  const now = Date.now();
  if (now - lastWarmupAt < WARMUP_COOLDOWN_MS) return;
  lastWarmupAt = now;

  fetchWithTimeout(
    `${URL}/auth/v1/health`,
    { method: 'HEAD', headers: { apikey: KEY } },
    4_000,
  ).catch(() => {});
}

/**
 * Reads the persisted Supabase session straight from AsyncStorage with ZERO
 * network calls. Unlike `supabase.auth.getSession()`, this never blocks cold
 * boot waiting for a network refresh when the 1-hour JWT expired overnight.
 */
export async function readCachedSession(): Promise<Session | null> {
  if (!SUPABASE_AUTH_STORAGE_KEY) return null;
  try {
    const raw = await AsyncStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session> | null;
    if (
      parsed &&
      typeof parsed.access_token === 'string' &&
      typeof parsed.refresh_token === 'string' &&
      parsed.user &&
      typeof parsed.user.id === 'string'
    ) {
      return parsed as Session;
    }
    return null;
  } catch {
    return null;
  }
}

export function isSessionExpiringSoon(session: Session | null): boolean {
  if (!session?.expires_at) return true;
  return session.expires_at * 1000 - Date.now() < EXPIRY_BUFFER_MS;
}

export const supabase = createClient(URL, KEY, {
  auth: {
    storage: AsyncStorage,
    storageKey: SUPABASE_AUTH_STORAGE_KEY || undefined,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    fetch: resilientFetch,
  },
});

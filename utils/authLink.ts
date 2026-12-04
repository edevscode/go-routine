import * as Linking from 'expo-linking';
import { type Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { prefetchHomeData } from './cache';

export interface AuthLinkResult {
  session: Session | null;
  isRecovery: boolean;
}

const RECENT_RESULT_TTL_MS = 15_000;
const inFlightByUrl = new Map<string, Promise<AuthLinkResult>>();
const recentByUrl   = new Map<string, { result: AuthLinkResult; ts: number }>();

function pruneRecent(now: number) {
  if (recentByUrl.size <= 10) return;
  for (const [key, entry] of recentByUrl.entries()) {
    if (now - entry.ts > RECENT_RESULT_TTL_MS) {
      recentByUrl.delete(key);
    }
  }
}

async function resolveAuthFromUrl(url: string): Promise<AuthLinkResult> {
  const isRecovery =
    url.includes('reset-password') ||
    url.includes('type=recovery') ||
    url.includes('type=invite');

  const parsed = Linking.parse(url);
  const code = (parsed.queryParams as Record<string, string> | null)?.code;

  if (code) {
    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data?.session) {
        prefetchHomeData(data.session.user.id);
        return { session: data.session, isRecovery };
      }
    } catch (e) {
      console.warn('Error exchanging PKCE code:', e);
    }
    return { session: null, isRecovery };
  }

  // Handle hash fragments or query strings for access_token / refresh_token
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  const paramStr =
    hashIdx !== -1
      ? url.substring(hashIdx + 1)
      : queryIdx !== -1
        ? url.substring(queryIdx + 1)
        : '';

  if (paramStr) {
    const params = new URLSearchParams(paramStr);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');

    if (accessToken && refreshToken) {
      try {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!error && data?.session) {
          prefetchHomeData(data.session.user.id);
          return { session: data.session, isRecovery };
        }
      } catch (e) {
        console.warn('Error setting session from URL tokens:', e);
      }
    }
  }

  return { session: null, isRecovery };
}

/**
 * Shared by the cold/foreground deep-link listener (App.tsx) and the
 * Google sign-in browser-session result (LoginScreen/SignUpScreen).
 *
 * Deduplicates concurrent/back-to-back calls for the exact same callback URL so
 * both listeners share ONE single network exchange instead of fighting over
 * Supabase's auth lock or burning a single-use PKCE code twice.
 */
export function completeAuthFromUrl(url: string): Promise<AuthLinkResult> {
  const now = Date.now();
  const cached = recentByUrl.get(url);
  if (cached && now - cached.ts < RECENT_RESULT_TTL_MS && cached.result.session) {
    return Promise.resolve(cached.result);
  }

  const existing = inFlightByUrl.get(url);
  if (existing) return existing;

  const task = resolveAuthFromUrl(url)
    .then((result) => {
      if (result.session) {
        recentByUrl.set(url, { result, ts: Date.now() });
        pruneRecent(Date.now());
      }
      return result;
    })
    .finally(() => {
      inFlightByUrl.delete(url);
    });

  inFlightByUrl.set(url, task);
  return task;
}

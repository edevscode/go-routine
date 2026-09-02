import * as Linking from 'expo-linking';
import { type Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface AuthLinkResult {
  session: Session | null;
  isRecovery: boolean;
}

// Shared by the cold/foreground deep-link listener (App.tsx) and the
// Google sign-in browser-session result (LoginScreen.tsx) — both hand us
// a redirect URL that may carry a PKCE `code` or raw access/refresh tokens.
export async function completeAuthFromUrl(url: string): Promise<AuthLinkResult> {
  const isRecovery =
    url.includes('reset-password') ||
    url.includes('type=recovery') ||
    url.includes('type=invite');

  const parsed = Linking.parse(url);
  const code = (parsed.queryParams as Record<string, string> | null)?.code;

  if (code) {
    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data?.session) return { session: data.session, isRecovery };
    } catch (e) {
      console.warn('Error exchanging PKCE code:', e);
    }
    return { session: null, isRecovery };
  }

  // Handle hash fragments or query strings for access_token / refresh_token
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  const paramStr = hashIdx !== -1 ? url.substring(hashIdx + 1) : queryIdx !== -1 ? url.substring(queryIdx + 1) : '';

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
        if (!error && data?.session) return { session: data.session, isRecovery };
      } catch (e) {
        console.warn('Error setting session from URL tokens:', e);
      }
    }
  }

  return { session: null, isRecovery };
}

import 'react-native-url-polyfill/auto';
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  InteractionManager,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { type Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { isSessionExpiringSoon, readCachedSession, supabase } from './lib/supabase';
import HomeScreen from './screens/HomeScreen';
import { clearHomeCache, invalidateHomeCache, prefetchHomeData, readHomeCache } from './utils/cache';

// Lazy-load auth screens so logged-in cold boot skips parsing unused auth UI modules
const LoginScreen          = lazy(() => import('./screens/LoginScreen'));
const SignUpScreen         = lazy(() => import('./screens/SignUpScreen'));
const ForgotPasswordScreen = lazy(() => import('./screens/ForgotPasswordScreen'));
const ResetPasswordScreen  = lazy(() => import('./screens/ResetPasswordScreen'));
import {
  ACTION_MARK_DONE,
  ACTION_SNOOZE_10,
  SNOOZE_MINUTES,
  cancelAllNotificationsOnLogout,
  cancelLocalHabitNudges,
  clearPushToken,
  markAppPresence,
  markRoutineCompletedFromNotification,
  registerPushTokenSilently,
  snoozeRoutineAlarm,
  syncPendingNativeCompletions,
} from './utils/notifications';
import { completeAuthFromUrl } from './utils/authLink';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { Colors } from './constants/theme';
import NotificationBanner, { type BannerPayload } from './components/NotificationBanner';

WebBrowser.maybeCompleteAuthSession();

const DEDUPE_WINDOW_MS = 90_000;
const PRESENCE_HEARTBEAT_MS = 4 * 60 * 1000; // 4 min heartbeat while using the app

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: '#0F0E17', paddingTop: 60, paddingHorizontal: 20 }}>
          <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#FF453A', marginBottom: 10 }}>Crash details:</Text>
          <ScrollView>
            <Text style={{ fontSize: 12, color: '#F2F2F7' }}>{String(this.state.error)}</Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

function AppInner() {
  const { scheme } = useTheme();
  const colors = Colors[scheme];

  const [session, setSession]                     = useState<Session | null>(null);
  const [initialized, setInit]                    = useState(false);
  const [authReadySeq, setAuthReadySeq]           = useState(0);
  const [authCheckDone, setAuthCheckDone]         = useState(false);
  const [authScreen, setAuthScreen]               = useState<'login' | 'signup' | 'forgot'>('login');
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const [banner, setBanner]                       = useState<BannerPayload | null>(null);
  const [completedSignal, setCompletedSignal]     = useState<{ routineIds: string[]; seq: number } | null>(null);
  const [focusTabSignal, setFocusTabSignal]       = useState<{ tab: number; seq: number } | null>(null);

  const sessionRef        = useRef<Session | null>(null);
  sessionRef.current      = session;
  const recentNotifsRef   = useRef<Map<string, number>>(new Map());
  const handledRespIdsRef = useRef<Set<string>>(new Set());

  // ── Notification action handlers (OS buttons & foreground banner) ────────────

  const handleMarkRoutineDone = useCallback(async (routineId: string, routineText?: string) => {
    const uid = sessionRef.current?.user?.id;
    if (!uid) return;
    await markRoutineCompletedFromNotification(uid, routineId);
    invalidateHomeCache(uid).catch(() => {});
    setCompletedSignal({ routineIds: [routineId], seq: Date.now() });
    setBanner({
      title: 'Routine Completed',
      body: routineText ? `"${routineText}" marked done for today!` : 'Marked done for today!',
    });
  }, []);

  const handleSnoozeRoutine = useCallback(async (routineId: string, routineText?: string) => {
    const label = routineText || 'Routine';
    await snoozeRoutineAlarm(routineId, label, SNOOZE_MINUTES);
    setBanner({
      title: `Snoozed ${SNOOZE_MINUTES} min`,
      body: `We'll remind you about "${label}" in ${SNOOZE_MINUTES} minutes.`,
    });
  }, []);

  const handleNotificationResponse = useCallback(
    async (response: Notifications.NotificationResponse) => {
      const reqId    = response.notification.request.identifier;
      const actionId = response.actionIdentifier;
      const key      = `${reqId}:${actionId}`;
      if (handledRespIdsRef.current.has(key)) return;
      handledRespIdsRef.current.add(key);

      const content     = response.notification.request.content;
      const data        = (content.data ?? {}) as Record<string, unknown>;
      const type        = typeof data.type === 'string' ? data.type : undefined;
      const routineId   = typeof data.routineId === 'string' ? data.routineId : undefined;
      const routineText =
        typeof data.routineText === 'string'
          ? data.routineText
          : (content.title ?? 'Routine').replace(/^[⏰🔔💤🔥]\s*(Snoozed:\s*)?/, '');

      if (actionId === ACTION_MARK_DONE) {
        if (routineId) {
          await handleMarkRoutineDone(routineId, routineText);
        }
        Notifications.dismissNotificationAsync(reqId).catch(() => {});
        return;
      }

      if (actionId === ACTION_SNOOZE_10) {
        if (routineId) {
          await handleSnoozeRoutine(routineId, routineText);
        }
        Notifications.dismissNotificationAsync(reqId).catch(() => {});
        return;
      }

      // Tapping a 4-hour Habit Inactivity notification opens Habits tab (Tab 1)
      if (type === 'habit_nudge') {
        setFocusTabSignal({ tab: 1, seq: Date.now() });
        return;
      }

      // Default routine notification tap opens Home timeline (Tab 0)
      setFocusTabSignal({ tab: 0, seq: Date.now() });
      if (routineId && type === 'routine_alarm') {
        setBanner({
          title: content.title ?? `⏰ ${routineText}`,
          body: content.body ?? 'Tap Mark Done or Snooze below.',
          routineId,
          routineText,
          isAlarm: true,
        });
      }
    },
    [handleMarkRoutineDone, handleSnoozeRoutine],
  );

  // ── Core auth, deep links, and notification listeners ────────────────────────

  useEffect(() => {
    let active = true;

    // 1. INSTANT LOCAL BOOT (< 30 ms, ZERO network wait!):
    // Read persisted session + cached Home data directly from AsyncStorage so cold launch
    // paints the user's timeline immediately even when the 1-hour JWT expired overnight
    // or Wi-Fi is slow/offline.
    readCachedSession()
      .then(async (cached) => {
        if (!active) return;
        if (cached?.user?.id) {
          // Warm memoryCache before mounting HomeScreen so frame 1 renders with zero spinner
          await readHomeCache(cached.user.id).catch(() => null);
          if (!active) return;
          const freshToken = !isSessionExpiringSoon(cached);
          if (freshToken) {
            prefetchHomeData(cached.user.id);
            setAuthReadySeq((n) => n + 1);
          }
          setSession(cached);
        }
        setInit(true);
      })
      .catch(() => {
        if (active) setInit(true);
      });

    // 2. NON-BLOCKING LIVE AUTH REFRESH:
    // Refresh an expired JWT silently in the background; never kick out an offline user
    // on transient network timeouts — only clear session if Supabase actually revoked it.
    supabase.auth
      .getSession()
      .then(async ({ data: { session: liveSession }, error }) => {
        if (!active) return;
        if (liveSession?.user?.id) {
          prefetchHomeData(liveSession.user.id);
          setSession(liveSession);
          setAuthReadySeq((n) => n + 1);
          setInit(true);
        } else {
          // Only drop to LoginScreen if the refresh token was explicitly rejected / cleared from disk
          const stillOnDisk = await readCachedSession();
          if (!active) return;
          const errStatus = (error as { status?: number } | null)?.status;
          const errMsg = (error?.message ?? '').toLowerCase();
          const isRevoked =
            !stillOnDisk ||
            errStatus === 400 ||
            errStatus === 401 ||
            errMsg.includes('invalid refresh token') ||
            errMsg.includes('refresh_token_not_found') ||
            errMsg.includes('invalid_grant');
          if (isRevoked) {
            setSession(null);
          }
          setInit(true);
        }
      })
      .catch(() => {
        if (active) setInit(true);
      })
      .finally(() => {
        if (active) setAuthCheckDone(true);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (s?.user?.id) {
        prefetchHomeData(s.user.id);
        setSession(s);
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
          setAuthReadySeq((n) => n + 1);
        }
        setInit(true);
      } else if (event === 'SIGNED_OUT') {
        setSession(null);
        setShowPasswordReset(false);
        setInit(true);
      }
      if (event === 'PASSWORD_RECOVERY') {
        setShowPasswordReset(true);
      }
    });

    // Foreground arrival listener (suppresses habit inactivity nudges while user is in-app!)
    const notifSub = Notifications.addNotificationReceivedListener((notif) => {
      const content = notif.request.content;
      const title   = content.title ?? '';
      const body    = content.body  ?? '';
      if (!title && !body) return;

      const data            = (content.data ?? {}) as Record<string, unknown>;
      const type            = typeof data.type === 'string' ? data.type : 'general';
      const routineId       = typeof data.routineId === 'string' ? data.routineId : undefined;
      const routineText     = typeof data.routineText === 'string' ? data.routineText : undefined;
      const scheduledMinute = typeof data.scheduledMinute === 'string' ? data.scheduledMinute : undefined;

      // Never show a "haven't visited app" habit nudge while the user IS inside the app
      if (type === 'habit_nudge') {
        return;
      }

      const now = Date.now();
      const dedupeKey = `${type}:${routineId ?? 'none'}:${scheduledMinute ?? Math.floor(now / 60_000)}`;
      const lastSeen = recentNotifsRef.current.get(dedupeKey);
      if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
        return;
      }
      recentNotifsRef.current.set(dedupeKey, now);
      if (recentNotifsRef.current.size > 40) {
        for (const [k, ts] of recentNotifsRef.current.entries()) {
          if (now - ts > DEDUPE_WINDOW_MS) recentNotifsRef.current.delete(k);
        }
      }

      setBanner({
        title,
        body,
        routineId,
        routineText,
        isAlarm: type === 'routine_alarm',
      });
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response).catch(() => {});
    });

    async function handleDeepLink(url: string | null) {
      if (!url) return;
      if (
        !url.includes('auth-callback') &&
        !url.includes('reset-password') &&
        !url.includes('access_token=') &&
        !url.includes('code=')
      ) {
        return;
      }
      const { session: s, isRecovery } = await completeAuthFromUrl(url);
      if (s) {
        prefetchHomeData(s.user.id);
        setSession(s);
        setAuthReadySeq((n) => n + 1);
      }
      if (isRecovery && s) setShowPasswordReset(true);
    }

    Linking.getInitialURL().then((url) => { if (url) handleDeepLink(url); });
    const linkSub = Linking.addEventListener('url', ({ url }) => { if (url) handleDeepLink(url); });

    return () => {
      active = false;
      subscription.unsubscribe();
      notifSub.remove();
      responseSub.remove();
      linkSub.remove();
    };
  }, [handleNotificationResponse]);

  // ── Cold-start notification action handler ───────────────────────────────────

  useEffect(() => {
    if (!initialized || !session || Platform.OS === 'web') return;
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleNotificationResponse(lastResponse)
        .catch(() => {})
        .finally(() => {
          Notifications.clearLastNotificationResponse();
        });
    }
  }, [initialized, session, handleNotificationResponse]);

  // ── Silent zero-config FCM registration, presence heartbeat & lockscreen sync ─

  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;

    // Sync any routines marked done from the native lockscreen AlarmActivity (local read first)
    syncPendingNativeCompletions(uid)
      .then((ids) => {
        if (ids.length > 0) {
          invalidateHomeCache(uid).catch(() => {});
          setCompletedSignal({ routineIds: ids, seq: Date.now() });
        }
      })
      .catch(() => {});

    // Defer FCM registration & channel setup until after first paint so startup network/bridge
    // bandwidth goes 100% to loading and rendering the user's timeline first.
    const deferredHandle = InteractionManager.runAfterInteractions(() => {
      cancelLocalHabitNudges().catch(() => {});
      registerPushTokenSilently(uid)
        .then((synced) => {
          // syncSettingsToServer already sets is_app_active=true; only fallback if registration skipped
          if (!synced) markAppPresence(uid, true).catch(() => {});
        })
        .catch(() => markAppPresence(uid, true).catch(() => {}));
    });

    const tokenSub = Notifications.addPushTokenListener(() => {
      registerPushTokenSilently(uid).catch(() => {});
    });

    // Heartbeat while active so server never fires the 4-hour habit inactivity rule while in-app
    const heartbeat = setInterval(() => {
      if (AppState.currentState === 'active') {
        markAppPresence(uid, true).catch(() => {});
      }
    }, PRESENCE_HEARTBEAT_MS);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        cancelLocalHabitNudges().catch(() => {});
        // If the cached session was still expired from an offline cold start, refresh silently now
        if (isSessionExpiringSoon(sessionRef.current)) {
          supabase.auth
            .getSession()
            .then(({ data: { session: refreshed } }) => {
              if (refreshed?.user?.id) {
                setSession(refreshed);
                setAuthReadySeq((n) => n + 1);
              }
            })
            .catch(() => {});
        }
        markAppPresence(uid, true).catch(() => {});
        syncPendingNativeCompletions(uid)
          .then((ids) => {
            if (ids.length > 0) {
              invalidateHomeCache(uid).catch(() => {});
              setCompletedSignal({ routineIds: ids, seq: Date.now() });
            }
          })
          .catch(() => {});
      } else {
        // User left app -> start the 4-hour inactivity clock from now
        markAppPresence(uid, false).catch(() => {});
      }
    });

    return () => {
      deferredHandle.cancel();
      clearInterval(heartbeat);
      tokenSub.remove();
      appStateSub.remove();
    };
  }, [session?.user?.id]);

  // ── Android hardware back button for auth screens & password reset overlay ───

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showPasswordReset) {
        setShowPasswordReset(false);
        return true;
      }
      if (!session && authScreen !== 'login') {
        setAuthScreen('login');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showPasswordReset, session, authScreen]);

  // ── Logout ───────────────────────────────────────────────────────────────────

  async function handleLogout() {
    const uid = sessionRef.current?.user?.id;
    if (uid) {
      await Promise.all([
        clearPushToken(uid).catch(() => {}),
        clearHomeCache(uid).catch(() => {}),
      ]);
    }
    await cancelAllNotificationsOnLogout().catch(() => {});
    setSession(null);
    setAuthReadySeq(0);
    setShowPasswordReset(false);
    supabase.auth.signOut().catch(() => {
      supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    });
  }

  if (!initialized) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      {session ? (
        <HomeScreen
          userId={session.user.id}
          onLogout={handleLogout}
          completedRoutineSignal={completedSignal}
          focusTabSignal={focusTabSignal}
          authReadySeq={authReadySeq}
          authCheckDone={authCheckDone}
        />
      ) : (
        <Suspense
          fallback={
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          }
        >
          {authScreen === 'signup' ? (
            <SignUpScreen onGoLogin={() => setAuthScreen('login')} />
          ) : authScreen === 'forgot' ? (
            <ForgotPasswordScreen onBack={() => setAuthScreen('login')} />
          ) : (
            <LoginScreen
              onGoSignUp={() => setAuthScreen('signup')}
              onForgotPassword={() => setAuthScreen('forgot')}
            />
          )}
        </Suspense>
      )}

      {/* Password reset overlay — shown after user taps the recovery email link */}
      {showPasswordReset && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 999, elevation: 999 }]}>
          <Suspense
            fallback={
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            }
          >
            <ResetPasswordScreen
              title="Set New Password"
              onSuccess={() => { setShowPasswordReset(false); setAuthScreen('login'); }}
              onBack={() => setShowPasswordReset(false)}
            />
          </Suspense>
        </View>
      )}

      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <NotificationBanner
          notification={banner}
          onDismiss={() => setBanner(null)}
          onMarkDone={handleMarkRoutineDone}
          onSnooze={handleSnoozeRoutine}
        />
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ErrorBoundary>
          <AppInner />
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

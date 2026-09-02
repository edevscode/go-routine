import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { type Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './lib/supabase';
import HomeScreen from './screens/HomeScreen';
import LoginScreen from './screens/LoginScreen';
import SignUpScreen from './screens/SignUpScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import { requestPermissions, setupNotifications } from './utils/notifications';
import { completeAuthFromUrl } from './utils/authLink';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { Colors } from './constants/theme';
import NotificationBanner, { type BannerPayload } from './components/NotificationBanner';

// Required once at app startup so expo-web-browser can resolve the promise
// from openAuthSessionAsync (used by the Google sign-in flow) on web/some platforms.
WebBrowser.maybeCompleteAuthSession();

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

  const [session, setSession]       = useState<Session | null>(null);
  const [initialized, setInit]      = useState(false);
  const [authScreen, setAuthScreen] = useState<'login' | 'signup' | 'forgot'>('login');
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const [banner, setBanner]         = useState<BannerPayload | null>(null);
  const listenerRef = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    requestPermissions().then(() => {
      setupNotifications();
    });

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setInit(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) setSession(s);
      if (event === 'PASSWORD_RECOVERY') {
        setShowPasswordReset(true);
      }
    });

    // Show in-app banner when a notification arrives while the app is open.
    // Background/closed notifications are handled by the OS automatically.
    listenerRef.current = Notifications.addNotificationReceivedListener((notif) => {
      const title = notif.request.content.title ?? '';
      const body  = notif.request.content.body  ?? '';
      if (title || body) setBanner({ title, body });
    });

    // Handle deep links for email confirmation, Google sign-in, and password recovery.
    async function handleDeepLink(url: string | null) {
      if (!url) return;
      const { session: s, isRecovery } = await completeAuthFromUrl(url);
      if (s) setSession(s);
      if (isRecovery) setShowPasswordReset(true);
    }

    // Handle link if app was opened cold from the confirmation email
    Linking.getInitialURL().then((url) => { if (url) handleDeepLink(url); });

    // Handle link if app was already open
    const linkSub = Linking.addEventListener('url', ({ url }) => { if (url) handleDeepLink(url); });

    return () => {
      subscription.unsubscribe();
      listenerRef.current?.remove();
      linkSub.remove();
    };
  }, []);

  async function handleLogout() {
    setSession(null);
    setShowPasswordReset(false);
    supabase.auth.signOut({ scope: 'local' }).catch(() => {});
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
        <HomeScreen userId={session.user.id} onLogout={handleLogout} />
      ) : authScreen === 'signup' ? (
        <SignUpScreen onGoLogin={() => setAuthScreen('login')} />
      ) : authScreen === 'forgot' ? (
        <ForgotPasswordScreen onBack={() => setAuthScreen('login')} />
      ) : (
        <LoginScreen
          onGoSignUp={() => setAuthScreen('signup')}
          onForgotPassword={() => setAuthScreen('forgot')}
        />
      )}

      {/* Password reset overlay — shown after user taps the recovery email link */}
      {showPasswordReset && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 999, elevation: 999 }]}>
          <ResetPasswordScreen
            title="Set New Password"
            onSuccess={() => { setShowPasswordReset(false); setAuthScreen('login'); }}
            onBack={() => setShowPasswordReset(false)}
          />
        </View>
      )}

      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <NotificationBanner notification={banner} onDismiss={() => setBanner(null)} />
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

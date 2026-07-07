import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { type Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import { supabase } from './lib/supabase';
import HomeScreen from './screens/HomeScreen';
import LoginScreen from './screens/LoginScreen';
import SignUpScreen from './screens/SignUpScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import { requestPermissions, setupNotifications } from './utils/notifications';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { Colors } from './constants/theme';
import NotificationBanner, { type BannerPayload } from './components/NotificationBanner';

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

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });

    // Show in-app banner when a notification arrives while the app is open.
    // Background/closed notifications are handled by the OS automatically.
    listenerRef.current = Notifications.addNotificationReceivedListener((notif) => {
      const title = notif.request.content.title ?? '';
      const body  = notif.request.content.body  ?? '';
      if (title || body) setBanner({ title, body });
    });

    // Handle deep links:
    //   goroutine://auth-callback   → email confirmation (type=signup)
    //   goroutine://reset-password  → password recovery  (type=recovery)
    function handleDeepLink({ url }: { url: string }) {
      const parsed = Linking.parse(url);
      const params = parsed.queryParams as Record<string, string> | null;
      const access_token  = params?.access_token;
      const refresh_token = params?.refresh_token;
      const type          = params?.type;
      if (access_token && refresh_token) {
        supabase.auth.setSession({ access_token, refresh_token }).catch(() => {});
        if (type === 'recovery') {
          setShowPasswordReset(true);
        }
      }
    }

    // Handle link if app was opened cold from the confirmation email
    Linking.getInitialURL().then((url) => { if (url) handleDeepLink({ url }); });

    // Handle link if app was already open
    const linkSub = Linking.addEventListener('url', handleDeepLink);

    return () => {
      subscription.unsubscribe();
      listenerRef.current?.remove();
      linkSub.remove();
    };
  }, []);

  async function handleLogout() {
    await supabase.auth.signOut();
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
        <View style={StyleSheet.absoluteFill}>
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

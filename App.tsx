import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { type Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import { supabase } from './lib/supabase';
import HomeScreen from './screens/HomeScreen';
import LoginScreen from './screens/LoginScreen';
import SignUpScreen from './screens/SignUpScreen';
import { promptBatteryOptimizationIfNeeded, requestPermissions, setupNotifications } from './utils/notifications';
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
  const [authScreen, setAuthScreen] = useState<'login' | 'signup'>('login');
  const [banner, setBanner]         = useState<BannerPayload | null>(null);
  const listenerRef = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    requestPermissions().then((granted) => {
      setupNotifications();
      if (granted) promptBatteryOptimizationIfNeeded();
    });

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setInit(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });

    // Intercept foreground notifications and show our custom in-app banner
    // instead of the system heads-up (shouldShowAlert is false in the handler).
    listenerRef.current = Notifications.addNotificationReceivedListener((notif) => {
      const title = notif.request.content.title ?? '';
      const body  = notif.request.content.body  ?? '';
      if (title || body) setBanner({ title, body });
    });

    return () => {
      subscription.unsubscribe();
      listenerRef.current?.remove();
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
      ) : (
        <LoginScreen onGoSignUp={() => setAuthScreen('signup')} />
      )}

      {/* Absolutely fills the root so the banner is never clipped by any child view */}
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

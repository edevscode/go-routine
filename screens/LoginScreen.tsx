import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase, warmUpSupabaseConnection } from '../lib/supabase';
import { completeAuthFromUrl } from '../utils/authLink';
import { prefetchHomeData } from '../utils/cache';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  onGoSignUp: () => void;
  onForgotPassword: () => void;
}

export default function LoginScreen({ onGoSignUp, onForgotPassword }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const topPad = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight ?? 24)
    : insets.top;

  // Warm up Chrome Custom Tabs & Supabase TLS socket while user is on LoginScreen
  useEffect(() => {
    warmUpSupabaseConnection();
    if (Platform.OS !== 'web') {
      WebBrowser.warmUpAsync().catch(() => {});
      return () => {
        WebBrowser.coolDownAsync().catch(() => {});
      };
    }
  }, []);

  async function handleSignIn() {
    setError('');
    if (!email.trim()) { setError('Please enter your email.'); return; }
    if (!email.includes('@')) { setError('Enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }

    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (err) {
        setLoading(false);
        const lower = err.message.toLowerCase();
        setError(
          lower.includes('invalid login credentials')
            ? 'Incorrect email or password.'
            : lower.includes('timed out') || lower.includes('network')
              ? 'Connection timed out. Please check your Wi-Fi or try mobile data.'
              : err.message,
        );
        return;
      }

      // Immediately start loading Home data before React swaps LoginScreen -> HomeScreen
      if (data.session?.user?.id) {
        prefetchHomeData(data.session.user.id);
      } else {
        setLoading(false);
      }
      // On success App.tsx's onAuthStateChange fires → HomeScreen shown automatically
    } catch {
      setLoading(false);
      setError('Connection timed out. Please check your Wi-Fi or try mobile data.');
    }
  }

  async function handleGoogle() {
    setError('');
    setGoogleLoading(true);
    try {
      const redirectTo = Linking.createURL('auth-callback');
      const { data, error: err } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (err || !data?.url) {
        setError(err?.message ?? 'Could not start Google sign-in.');
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success' || !result.url) return;

      const { session } = await completeAuthFromUrl(result.url);
      if (!session) setError('Google sign-in failed. Please check your connection and try again.');
      // On success App.tsx's onAuthStateChange fires → HomeScreen shown automatically
    } catch {
      setError('Connection timed out. Please check your Wi-Fi or try mobile data.');
    } finally {
      setGoogleLoading(false);
    }
  }

  function handleApple() {
    Alert.alert('Coming soon', 'Apple sign-in will be available in a future update.');
  }

  function handleForgot() {
    onForgotPassword();
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topPad }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ── Brand ─────────────────────────────── */}
          <View style={styles.brand}>
            <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.xxl + 6) }]}>
              Go Routine
            </Text>
            <Text style={[styles.tagline, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
              Build habits that stick, every day.
            </Text>
          </View>

          {/* ── Card ──────────────────────────────── */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>

            {/* Email */}
            <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Email Address</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <TextInput
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                placeholder="Email"
                placeholderTextColor={colors.textMuted}
                value={email}
                onChangeText={(t) => { setEmail(t); setError(''); }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            {/* Password row */}
            <View style={styles.passHeader}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Password</Text>
              <TouchableOpacity onPress={handleForgot}>
                <Text style={[styles.forgot, { color: colors.primary, fontSize: s(FontSize.sm) }]}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                placeholder="Enter your password"
                placeholderTextColor={colors.textMuted}
                value={password}
                onChangeText={(t) => { setPassword(t); setError(''); }}
                secureTextEntry={!showPass}
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn}>
                <Ionicons name={showPass ? 'eye-outline' : 'eye-off-outline'} size={s(18)} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Error */}
            {!!error && (
              <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
            )}

            {/* Sign In */}
            <TouchableOpacity
              style={[styles.signInBtn, { backgroundColor: loading ? colors.border : colors.primary }]}
              onPress={handleSignIn}
              activeOpacity={0.85}
              disabled={loading}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(Spacing.xs) }}>
                <Text style={[styles.signInText, { fontSize: s(FontSize.md) }]}>
                  {loading ? 'Signing in…' : 'Sign In'}
                </Text>
                {!loading && (
                  <Ionicons name="arrow-forward" size={s(18)} color="#fff" />
                )}
              </View>
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                OR CONTINUE WITH
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Social buttons */}
            <View style={styles.socialRow}>
              <TouchableOpacity
                style={[styles.socialBtn, { borderColor: colors.border, opacity: googleLoading ? 0.6 : 1 }]}
                onPress={handleGoogle}
                activeOpacity={0.8}
                disabled={googleLoading}
              >
                {googleLoading ? (
                  <ActivityIndicator size="small" color={colors.text} />
                ) : (
                  <Text style={styles.socialIcon}>G</Text>
                )}
                <Text style={[styles.socialText, { color: colors.text, fontSize: s(FontSize.base) }]}>
                  {googleLoading ? 'Connecting…' : 'Google'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.socialBtn, { borderColor: colors.border }]}
                onPress={handleApple}
                activeOpacity={0.8}
              >
                <Ionicons name="logo-apple" size={s(18)} color={colors.text} />
                <Text style={[styles.socialText, { color: colors.text, fontSize: s(FontSize.base) }]}>Apple</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ── Sign Up link ───────────────────────── */}
          <View style={styles.signUpRow}>
            <Text style={[styles.signUpPrompt, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
              Don't have an account?{'  '}
            </Text>
            <TouchableOpacity onPress={onGoSignUp}>
              <Text style={[styles.signUpLink, { color: colors.primary, fontSize: s(FontSize.base) }]}>Sign Up</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg },

  brand: { alignItems: 'center', marginBottom: Spacing.xl },
  appName: { fontWeight: '900', letterSpacing: -1 },
  tagline: { marginTop: Spacing.xs, textAlign: 'center', fontWeight: '400' },

  card: {
    borderRadius: Radius.xl + 4,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
    marginBottom: Spacing.xl,
    gap: Spacing.sm,
  },

  label: { fontWeight: '700' },
  passHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  forgot: { fontWeight: '600' },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? Spacing.md : 0,
    minHeight: 52,
  },
  inputIcon: { marginRight: Spacing.sm },
  input: { flex: 1, fontWeight: '400' },
  eyeBtn: { padding: 4 },

  errorText: { fontWeight: '500', marginTop: -4 },

  signInBtn: {
    borderRadius: Radius.full,
    paddingVertical: Spacing.md + 2,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  signInText: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginVertical: Spacing.xs },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontWeight: '600', letterSpacing: 0.8 },

  socialRow: { flexDirection: 'row', gap: Spacing.sm },
  socialBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm - 2,
    borderWidth: 1.5,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md - 2,
  },
  socialIcon: { fontSize: 16, fontWeight: '700', color: '#4285F4' },
  socialText: { fontWeight: '600' },

  signUpRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  signUpPrompt: { fontWeight: '400' },
  signUpLink: { fontWeight: '800' },
});

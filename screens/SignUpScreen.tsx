import React, { useEffect, useRef, useState } from 'react';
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
  onGoLogin: () => void;
}

export default function SignUpScreen({ onGoLogin }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();

  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [agreed, setAgreed]     = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Email confirmation step
  const [confirmed, setConfirmed]   = useState(false);
  const [sentEmail, setSentEmail]   = useState('');
  const [resending, setResending]   = useState(false);
  const [resendMsg, setResendMsg]   = useState('');
  const [cooldown, setCooldown]     = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    warmUpSupabaseConnection();
    if (Platform.OS !== 'web') {
      WebBrowser.warmUpAsync().catch(() => {});
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (Platform.OS !== 'web') {
        WebBrowser.coolDownAsync().catch(() => {});
      }
    };
  }, []);

  function startCooldown() {
    setCooldown(60);
    timerRef.current = setInterval(() => {
      setCooldown((c) => {
        if (c <= 1) { clearInterval(timerRef.current!); return 0; }
        return c - 1;
      });
    }, 1000);
  }

  async function handleResend() {
    setResending(true);
    setResendMsg('');
    const { error: err } = await supabase.auth.resend({
      type: 'signup',
      email: sentEmail,
      options: { emailRedirectTo: 'goroutine://auth-callback' },
    });
    setResending(false);
    if (err) {
      setResendMsg('Could not resend. Try again later.');
    } else {
      setResendMsg('Confirmation email resent!');
      startCooldown();
    }
  }

  const topPad = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight ?? 24)
    : insets.top;

  async function handleCreate() {
    setError('');
    if (!name.trim()) { setError('Please enter your name.'); return; }
    if (!email.includes('@')) { setError('Enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (!agreed) { setError('Please agree to the Terms & Conditions.'); return; }

    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { name: name.trim() },
          emailRedirectTo: 'goroutine://auth-callback',
        },
      });

      if (err) {
        setLoading(false);
        const lower = err.message.toLowerCase();
        setError(
          lower.includes('timed out') || lower.includes('network')
            ? 'Connection timed out. Please check your Wi-Fi or try mobile data.'
            : err.message,
        );
        return;
      }

      if (!data.session) {
        setLoading(false);
        setSentEmail(email.trim().toLowerCase());
        setConfirmed(true);
        startCooldown();
      } else {
        prefetchHomeData(data.session.user.id);
      }
      // If session exists, App.tsx onAuthStateChange fires → HomeScreen shown automatically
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

  function handleTerms() {
    Alert.alert('Terms & Conditions', 'Full terms will be available in a future update.');
  }

  function handlePrivacy() {
    Alert.alert('Privacy Policy', 'Privacy policy will be available in a future update.');
  }

  if (confirmed) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={styles.confirmWrap}>
          <View style={[styles.confirmIconBox, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="mail" size={s(40)} color={colors.primary} />
          </View>

          <Text style={[styles.confirmTitle, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
            Check your inbox
          </Text>
          <Text style={[styles.confirmSub, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
            We sent a confirmation link to
          </Text>
          <Text style={[styles.confirmEmail, { color: colors.text, fontSize: s(FontSize.base) }]}>
            {sentEmail}
          </Text>
          <Text style={[styles.confirmHint, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
            Click the link in the email to activate your account. Check your spam folder if you don't see it.
          </Text>

          {!!resendMsg && (
            <Text style={[
              styles.resendMsg,
              { color: resendMsg.includes('resent') ? colors.success ?? colors.primary : colors.danger,
                fontSize: s(FontSize.sm) },
            ]}>
              {resendMsg}
            </Text>
          )}

          <TouchableOpacity
            style={[
              styles.resendBtn,
              { borderColor: colors.primary, opacity: cooldown > 0 || resending ? 0.5 : 1 },
            ]}
            onPress={handleResend}
            disabled={cooldown > 0 || resending}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh-outline" size={s(16)} color={colors.primary} />
            <Text style={[styles.resendBtnText, { color: colors.primary, fontSize: s(FontSize.base) }]}>
              {resending ? 'Resending…' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onGoLogin} activeOpacity={0.7}>
            <Text style={[styles.backToLogin, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              Back to Login
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topPad }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ── Small app name ──────────────────────── */}
          <Text style={[styles.smallAppName, { color: colors.primary, fontSize: s(FontSize.lg) }]}>
            Go Routine
          </Text>

          {/* ── Big heading ─────────────────────────── */}
          <Text style={[styles.heading, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
            Join Go Routine
          </Text>
          <Text style={[styles.subheading, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
            Track your daily routines, build habits,{'\n'}and boost your productivity.
          </Text>

          {/* ── Card ────────────────────────────────── */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>

            {/* Full Name */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Full Name</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="person-outline" size={s(18)} color={colors.textMuted} style={styles.icon} />
                <TextInput
                  style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                  placeholder="Enter your name"
                  placeholderTextColor={colors.textMuted}
                  value={name}
                  onChangeText={(t) => { setName(t); setError(''); }}
                  autoCapitalize="words"
                />
              </View>
            </View>

            {/* Email */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Email Address</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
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
            </View>

            {/* Password */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Password</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={styles.icon} />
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
            </View>

            {/* Terms checkbox */}
            <TouchableOpacity
              style={styles.termsRow}
              onPress={() => { setAgreed((v) => !v); setError(''); }}
              activeOpacity={0.7}
            >
              <View style={[
                styles.checkbox,
                {
                  borderColor: agreed ? colors.primary : colors.border,
                  backgroundColor: agreed ? colors.primary : 'transparent',
                  width: s(20), height: s(20), borderRadius: s(10),
                },
              ]}>
                {agreed && <Ionicons name="checkmark" size={s(12)} color="#fff" />}
              </View>
              <Text style={[styles.termsText, { color: colors.textSecondary, fontSize: s(FontSize.sm) }]}>
                I agree to the{' '}
                <Text style={{ color: colors.primary, fontWeight: '700' }} onPress={handleTerms}>
                  Terms & Conditions
                </Text>
                {' '}and{'\n'}
                <Text style={{ color: colors.primary, fontWeight: '700' }} onPress={handlePrivacy}>
                  Privacy Policy
                </Text>
              </Text>
            </TouchableOpacity>

            {!!error && (
              <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
            )}

            {/* Create Account */}
            <TouchableOpacity
              style={[styles.createBtn, { backgroundColor: loading ? colors.border : colors.primary }]}
              onPress={handleCreate}
              activeOpacity={0.85}
              disabled={loading}
            >
              <Text style={[styles.createBtnText, { fontSize: s(FontSize.md + 1) }]}>
                {loading ? 'Creating account…' : 'Create Account'}
              </Text>
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                OR CONTINUE WITH
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Google */}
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
                {googleLoading ? 'Connecting…' : 'Continue with Google'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* ── Login link ──────────────────────────── */}
          <View style={styles.loginRow}>
            <Text style={[styles.loginPrompt, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
              Already have an account?{'  '}
            </Text>
            <TouchableOpacity onPress={onGoLogin}>
              <Text style={[styles.loginLink, { color: colors.primary, fontSize: s(FontSize.base) }]}>Log In</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },

  smallAppName: { textAlign: 'center', fontWeight: '900', letterSpacing: -0.5, marginBottom: Spacing.lg },

  heading: { textAlign: 'center', fontWeight: '800', letterSpacing: -0.5, marginBottom: Spacing.sm },
  subheading: { textAlign: 'center', lineHeight: 22, fontWeight: '400', marginBottom: Spacing.xl },

  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 20,
    elevation: 5,
    marginBottom: Spacing.xl,
  },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginVertical: Spacing.md },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontWeight: '600', letterSpacing: 0.8 },

  socialBtn: {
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

  fieldGroup: { marginBottom: Spacing.md },
  label: { fontWeight: '700', marginBottom: Spacing.xs + 2 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    minHeight: 54,
  },
  icon: { marginRight: Spacing.sm },
  input: { flex: 1, fontWeight: '400' },
  eyeBtn: { padding: 4 },

  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  checkbox: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  termsText: { flex: 1, lineHeight: 20, fontWeight: '400' },

  errorText: { fontWeight: '500', marginBottom: Spacing.sm, marginTop: -Spacing.xs },

  createBtn: {
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md + 4,
    alignItems: 'center',
  },
  createBtnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.2 },

  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md },
  loginPrompt: { fontWeight: '400' },
  loginLink: { fontWeight: '800' },

  // Confirmation step
  confirmWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  confirmIconBox: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  confirmTitle:  { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  confirmSub:    { fontWeight: '400', textAlign: 'center' },
  confirmEmail:  { fontWeight: '700', textAlign: 'center' },
  confirmHint:   { fontWeight: '400', textAlign: 'center', lineHeight: 20, marginTop: -Spacing.xs },
  resendMsg:     { fontWeight: '600', textAlign: 'center' },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1.5,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
  },
  resendBtnText: { fontWeight: '700' },
  backToLogin:   { fontWeight: '500', marginTop: Spacing.sm, textDecorationLine: 'underline' },
});

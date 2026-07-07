import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  onBack: () => void;
}

export default function ForgotPasswordScreen({ onBack }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const statusH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;

  const [email, setEmail]     = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [sent, setSent]       = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState('');
  const [cooldown, setCooldown]   = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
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

  async function handleSend() {
    setError('');
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: 'goroutine://reset-password' },
    );
    setLoading(false);
    if (err) { setError(err.message); return; }
    setSent(true);
    startCooldown();
  }

  async function handleResend() {
    setResending(true);
    setResendMsg('');
    const { error: err } = await supabase.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: 'goroutine://reset-password' },
    );
    setResending(false);
    if (err) {
      setResendMsg('Could not resend. Try again later.');
    } else {
      setResendMsg('Reset link resent!');
      startCooldown();
    }
  }

  if (sent) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusH + insets.top }]}>
        <TouchableOpacity style={[styles.backBtn, { marginLeft: s(Spacing.lg) }]} onPress={onBack}>
          <Ionicons name="arrow-back" size={s(22)} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.confirmWrap}>
          <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="mail" size={s(40)} color={colors.primary} />
          </View>

          <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
            Check your inbox
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
            We sent a password reset link to
          </Text>
          <Text style={[styles.emailText, { color: colors.text, fontSize: s(FontSize.base) }]}>
            {email.trim().toLowerCase()}
          </Text>
          <Text style={[styles.hint, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
            Click the link in the email to set a new password. Check your spam folder if you don't see it.
          </Text>

          {!!resendMsg && (
            <Text style={[
              styles.resendMsg,
              { color: resendMsg.includes('resent') ? colors.primary : colors.danger, fontSize: s(FontSize.sm) },
            ]}>
              {resendMsg}
            </Text>
          )}

          <TouchableOpacity
            style={[styles.resendBtn, { borderColor: colors.primary, opacity: cooldown > 0 || resending ? 0.5 : 1 }]}
            onPress={handleResend}
            disabled={cooldown > 0 || resending}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh-outline" size={s(16)} color={colors.primary} />
            <Text style={[styles.resendBtnText, { color: colors.primary, fontSize: s(FontSize.base) }]}>
              {resending ? 'Resending…' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend link'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backLink, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              Back to Login
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusH + insets.top }]}>
      <TouchableOpacity style={[styles.backBtn, { marginLeft: s(Spacing.lg) }]} onPress={onBack}>
        <Ionicons name="arrow-back" size={s(22)} color={colors.text} />
      </TouchableOpacity>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.formWrap, { paddingHorizontal: s(Spacing.lg) }]}>
          <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
            Forgot Password?
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontSize: s(FontSize.base), marginBottom: s(Spacing.xl) }]}>
            Enter your email and we'll send you a reset link.
          </Text>

          <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Ionicons name="mail-outline" size={s(18)} color={colors.textMuted} style={{ marginRight: Spacing.sm }} />
            <TextInput
              style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
              placeholder="name@example.com"
              placeholderTextColor={colors.textMuted}
              value={email}
              onChangeText={(t) => { setEmail(t); setError(''); }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
          </View>

          {!!error && (
            <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
          )}

          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: loading ? colors.border : colors.primary }]}
            onPress={handleSend}
            disabled={loading}
            activeOpacity={0.85}
          >
            <Text style={[styles.sendBtnText, { fontSize: s(FontSize.md) }]}>
              {loading ? 'Sending…' : 'Send Reset Link'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backBtn: { padding: Spacing.sm, alignSelf: 'flex-start', marginTop: Spacing.sm },

  formWrap: { flex: 1, justifyContent: 'center' },

  title: { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center', marginBottom: Spacing.sm },
  sub:   { fontWeight: '400', textAlign: 'center', lineHeight: 22 },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    minHeight: 52,
    marginBottom: Spacing.sm,
  },
  input: { flex: 1, fontWeight: '400' },
  errorText: { fontWeight: '500', marginBottom: Spacing.sm },

  sendBtn: {
    borderRadius: Radius.full,
    paddingVertical: Spacing.md + 2,
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  sendBtnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },

  // Confirmation step
  confirmWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  iconBox: {
    width: 90, height: 90, borderRadius: 45,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  emailText: { fontWeight: '700', textAlign: 'center' },
  hint:      { fontWeight: '400', textAlign: 'center', lineHeight: 20, marginTop: -Spacing.xs },
  resendMsg: { fontWeight: '600', textAlign: 'center' },
  resendBtn: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    borderWidth: 1.5, borderRadius: Radius.lg,
    paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
  },
  resendBtnText: { fontWeight: '700' },
  backLink: { fontWeight: '500', marginTop: Spacing.sm, textDecorationLine: 'underline' },
});

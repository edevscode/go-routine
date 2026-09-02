import React, { useState } from 'react';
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
  onSuccess: () => void;
  onBack: () => void;
}

type Step = 'form' | 'otp';

export default function ChangePasswordScreen({ onSuccess, onBack }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const statusBarH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;

  const [step, setStep]           = useState<Step>('form');
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass]     = useState('');
  const [confirm, setConfirm]     = useState('');
  const [otp, setOtp]             = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew]     = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');

  async function handleSendOtp() {
    setError('');
    if (!currentPass) { setError('Enter your current password.'); return; }
    if (newPass.length < 6) { setError('New password must be at least 6 characters.'); return; }
    if (newPass !== confirm) { setError('New passwords do not match.'); return; }

    setLoading(true);

    // 1. Get current user email
    const { data: { user } } = await supabase.auth.getUser();
    const email = user?.email ?? '';
    setUserEmail(email);

    // 2. Verify current password
    const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: currentPass });
    if (signInErr) {
      setLoading(false);
      setError('Current password is incorrect.');
      return;
    }

    // 3. Send a verifiable OTP to the user's email
    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    setLoading(false);

    if (otpErr) { setError(otpErr.message); return; }
    setStep('otp');
  }

  async function handleUpdatePassword() {
    setError('');
    if (!otp.trim()) { setError('Enter the OTP from your email.'); return; }

    setLoading(true);

    // Verify the OTP first — returns an error on wrong/expired code
    const { error: verifyErr } = await supabase.auth.verifyOtp({
      email: userEmail,
      token: otp.trim(),
      type: 'email',
    });
    if (verifyErr) {
      setLoading(false);
      setError('Invalid or expired code. Please try again.');
      return;
    }

    // OTP confirmed — safe to update the password
    const { error: updateErr } = await supabase.auth.updateUser({ password: newPass });
    setLoading(false);

    if (updateErr) { setError(updateErr.message); return; }
    onSuccess();
  }

  function PasswordField({
    label, value, onChange, show, onToggle, placeholder, autoFocus,
  }: {
    label: string;
    value: string;
    onChange: (t: string) => void;
    show: boolean;
    onToggle: () => void;
    placeholder: string;
    autoFocus?: boolean;
  }) {
    return (
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>{label}</Text>
        <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
          <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={{ marginRight: Spacing.sm }} />
          <TextInput
            style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            value={value}
            onChangeText={(t) => { onChange(t); setError(''); }}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoFocus={autoFocus}
          />
          <TouchableOpacity onPress={onToggle} style={styles.eyeBtn}>
            <Ionicons name={show ? 'eye-outline' : 'eye-off-outline'} size={s(18)} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusBarH + insets.top }]}>
      <View style={[styles.navRow, { paddingHorizontal: s(Spacing.md + 4) }]}>
        <TouchableOpacity
          onPress={step === 'otp' ? () => setStep('form') : onBack}
          style={[styles.backBtn, { backgroundColor: colors.surface }]}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={s(20)} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: colors.text, fontSize: s(FontSize.md) }]}>Change Password</Text>
        <View style={{ width: s(36), height: s(36) }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>

        {step === 'form' ? (
          <View style={[styles.body, { paddingHorizontal: s(Spacing.lg) }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="lock-closed" size={s(28)} color={colors.primary} />
            </View>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              Verify your current password, then we'll send a one-time code to your email to confirm the change.
            </Text>

            <PasswordField
              label="Current Password"
              value={currentPass}
              onChange={setCurrentPass}
              show={showCurrent}
              onToggle={() => setShowCurrent(v => !v)}
              placeholder="Enter current password"
              autoFocus
            />
            <PasswordField
              label="New Password"
              value={newPass}
              onChange={setNewPass}
              show={showNew}
              onToggle={() => setShowNew(v => !v)}
              placeholder="At least 6 characters"
            />
            <PasswordField
              label="Confirm New Password"
              value={confirm}
              onChange={setConfirm}
              show={showConfirm}
              onToggle={() => setShowConfirm(v => !v)}
              placeholder="Repeat new password"
            />

            {!!error && (
              <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: loading ? colors.border : colors.primary }]}
              onPress={handleSendOtp}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Ionicons name="mail-outline" size={s(18)} color="#fff" />
              <Text style={[styles.btnText, { fontSize: s(FontSize.md) }]}>
                {loading ? 'Verifying…' : 'Send OTP to Email'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[styles.body, { paddingHorizontal: s(Spacing.lg) }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="mail" size={s(28)} color={colors.primary} />
            </View>
            <Text style={[styles.otpTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
              Check your email
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              We sent a one-time code to your email. Enter it below to confirm your password change.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>One-Time Code</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Ionicons name="keypad-outline" size={s(18)} color={colors.textMuted} style={{ marginRight: Spacing.sm }} />
                <TextInput
                  style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                  placeholder="Enter OTP from email"
                  placeholderTextColor={colors.textMuted}
                  value={otp}
                  onChangeText={(t) => { setOtp(t); setError(''); }}
                  keyboardType="number-pad"
                  autoFocus
                />
              </View>
            </View>

            {!!error && (
              <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: loading ? colors.border : colors.primary }]}
              onPress={handleUpdatePassword}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-circle-outline" size={s(18)} color="#fff" />
              <Text style={[styles.btnText, { fontSize: s(FontSize.md) }]}>
                {loading ? 'Updating…' : 'Update Password'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  navTitle: { fontWeight: '800', letterSpacing: -0.3 },

  body: { flex: 1, justifyContent: 'center', gap: Spacing.md },

  iconBox: {
    width: 64, height: 64, borderRadius: 32,
    alignItems: 'center', justifyContent: 'center',
    alignSelf: 'center',
  },
  otpTitle: { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  subtitle: { fontWeight: '400', textAlign: 'center', lineHeight: 20 },

  fieldGroup: { gap: Spacing.xs },
  label: { fontWeight: '700' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    minHeight: 52,
  },
  input: { flex: 1, fontWeight: '400' },
  eyeBtn: { padding: 4 },
  errorText: { fontWeight: '500' },

  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.full,
    paddingVertical: Spacing.md + 2,
    marginTop: Spacing.xs,
  },
  btnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },
});

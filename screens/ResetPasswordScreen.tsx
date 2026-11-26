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
  onSuccess: () => void;
  onBack?: () => void;
  title?: string;
}

export default function ResetPasswordScreen({ onSuccess, onBack, title = 'Set New Password' }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight ?? 24)
    : insets.top;
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  const [password, setPassword]     = useState('');
  const [confirm, setConfirm]       = useState('');
  const [showPass, setShowPass]     = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [success, setSuccess]       = useState(false);

  async function handleUpdate() {
    setError('');
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }

    setLoading(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (err) { setError(err.message); return; }
    setSuccess(true);
    doneTimerRef.current = setTimeout(onSuccess, 1500);
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topPad }]}>
      {onBack && (
        <TouchableOpacity style={[styles.backBtn, { marginLeft: s(Spacing.lg) }]} onPress={onBack}>
          <Ionicons name="arrow-back" size={s(22)} color={colors.text} />
        </TouchableOpacity>
      )}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.wrap, { paddingHorizontal: s(Spacing.lg) }]}>

          <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="lock-closed" size={s(32)} color={colors.primary} />
          </View>

          <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.xxl) }]}>{title}</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
            Choose a strong password with at least 6 characters.
          </Text>

          {/* New password */}
          <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={{ marginRight: Spacing.sm }} />
            <TextInput
              style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
              placeholder="New password"
              placeholderTextColor={colors.textMuted}
              value={password}
              onChangeText={(t) => { setPassword(t); setError(''); }}
              secureTextEntry={!showPass}
              autoCapitalize="none"
              autoFocus
            />
            <TouchableOpacity onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn}>
              <Ionicons name={showPass ? 'eye-outline' : 'eye-off-outline'} size={s(18)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Confirm password */}
          <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={{ marginRight: Spacing.sm }} />
            <TextInput
              style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
              placeholder="Confirm new password"
              placeholderTextColor={colors.textMuted}
              value={confirm}
              onChangeText={(t) => { setConfirm(t); setError(''); }}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowConfirm((v) => !v)} style={styles.eyeBtn}>
              <Ionicons name={showConfirm ? 'eye-outline' : 'eye-off-outline'} size={s(18)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {!!error && (
            <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
          )}
          {success && (
            <Text style={[styles.successText, { color: colors.primary, fontSize: s(FontSize.sm) }]}>
              Password updated successfully!
            </Text>
          )}

          <TouchableOpacity
            style={[styles.updateBtn, { backgroundColor: loading || success ? colors.border : colors.primary }]}
            onPress={handleUpdate}
            disabled={loading || success}
            activeOpacity={0.85}
          >
            <Text style={[styles.updateBtnText, { fontSize: s(FontSize.md) }]}>
              {loading ? 'Updating…' : success ? 'Updated!' : 'Update Password'}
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

  wrap: { flex: 1, justifyContent: 'center', gap: Spacing.md },

  iconBox: {
    width: 72, height: 72, borderRadius: 36,
    alignItems: 'center', justifyContent: 'center',
    alignSelf: 'center', marginBottom: Spacing.xs,
  },
  title: { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  sub:   { fontWeight: '400', textAlign: 'center', lineHeight: 22, marginBottom: Spacing.sm },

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

  errorText:   { fontWeight: '500', marginTop: -Spacing.xs },
  successText: { fontWeight: '600', textAlign: 'center', marginTop: -Spacing.xs },

  updateBtn: {
    borderRadius: Radius.full,
    paddingVertical: Spacing.md + 2,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  updateBtnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },
});

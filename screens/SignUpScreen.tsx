import React, { useState } from 'react';
import {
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
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  onSignUp: () => void;
  onGoLogin: () => void;
}

export default function SignUpScreen({ onSignUp, onGoLogin }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

  const statusH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;

  function handleCreate() {
    setError('');
    if (!name.trim()) { setError('Please enter your name.'); return; }
    if (!email.includes('@')) { setError('Enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    onSignUp();
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusH + insets.top }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Back button */}
          <TouchableOpacity style={styles.backBtn} onPress={onGoLogin}>
            <Ionicons name="arrow-back" size={s(22)} color={colors.primary} />
          </TouchableOpacity>

          {/* Brand */}
          <View style={styles.brand}>
            <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.xxl + 6) }]}>
              Go Routine
            </Text>
            <Text style={[styles.tagline, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
              Start your journey today.
            </Text>
          </View>

          {/* Card */}
          <View style={[styles.card, { backgroundColor: colors.surface }]}>

            {/* Name */}
            <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Full Name</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="person-outline" size={s(18)} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                placeholder="Your name"
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={(t) => { setName(t); setError(''); }}
                autoCapitalize="words"
              />
            </View>

            {/* Email */}
            <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Email Address</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="mail-outline" size={s(18)} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                placeholder="name@example.com"
                placeholderTextColor={colors.textMuted}
                value={email}
                onChangeText={(t) => { setEmail(t); setError(''); }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            {/* Password */}
            <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Password</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                placeholder="Min. 6 characters"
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

            {!!error && (
              <Text style={[styles.errorText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>{error}</Text>
            )}

            {/* Create Account */}
            <TouchableOpacity
              style={[styles.createBtn, { backgroundColor: colors.primary }]}
              onPress={handleCreate}
              activeOpacity={0.85}
            >
              <Text style={[styles.createText, { fontSize: s(FontSize.md) }]}>Create Account  →</Text>
            </TouchableOpacity>
          </View>

          {/* Login link */}
          <View style={styles.loginRow}>
            <Text style={[styles.loginPrompt, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
              Already have an account?{'  '}
            </Text>
            <TouchableOpacity onPress={onGoLogin}>
              <Text style={[styles.loginLink, { color: colors.primary, fontSize: s(FontSize.base) }]}>Sign In</Text>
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

  backBtn: { position: 'absolute', top: Spacing.sm, left: 0, padding: Spacing.sm, zIndex: 10 },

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
  createBtn: { borderRadius: Radius.full, paddingVertical: Spacing.md + 2, alignItems: 'center', marginTop: Spacing.xs },
  createText: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },

  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  loginPrompt: { fontWeight: '400' },
  loginLink: { fontWeight: '800' },
});

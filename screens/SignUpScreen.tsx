import React, { useState } from 'react';
import {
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
import { supabase } from '../lib/supabase';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  onGoLogin: () => void;
}

const FEATURES = [
  { icon: 'flash' as const, color: '#22C55E', label: 'INSTANT START' },
  { icon: 'shield-checkmark' as const, color: '#8B5CF6', label: 'ZEN PRIVACY' },
  { icon: 'sparkles' as const, color: '#EC4899', label: 'AI GUIDED' },
];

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

  const statusH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;

  async function handleCreate() {
    setError('');
    if (!name.trim()) { setError('Please enter your name.'); return; }
    if (!email.includes('@')) { setError('Enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (!agreed) { setError('Please agree to the Terms & Conditions.'); return; }

    setLoading(true);
    const { data, error: err } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: 'goroutine://auth-callback',
      },
    });
    setLoading(false);

    if (err) { setError(err.message); return; }

    if (!data.session) {
      // Supabase project has email confirmation enabled
      Alert.alert(
        'Check your email',
        'We sent a confirmation link to your inbox. Verify it to continue.',
        [{ text: 'OK', onPress: onGoLogin }],
      );
    }
    // If session exists, App.tsx onAuthStateChange fires → HomeScreen shown automatically
  }

  function handleTerms() {
    Alert.alert('Terms & Conditions', 'Full terms will be available in a future update.');
  }

  function handlePrivacy() {
    Alert.alert('Privacy Policy', 'Privacy policy will be available in a future update.');
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusH + insets.top }]}>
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
            Begin your journey toward effortless{'\n'}discipline and daily clarity.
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
                <Ionicons name="mail-outline" size={s(18)} color={colors.textMuted} style={styles.icon} />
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
            </View>

            {/* Password */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Password</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="lock-closed-outline" size={s(18)} color={colors.textMuted} style={styles.icon} />
                <TextInput
                  style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                  placeholder="Create a strong password"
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

          {/* ── Feature badges ──────────────────────── */}
          <View style={styles.featuresRow}>
            {FEATURES.map((f) => (
              <View key={f.label} style={styles.featureItem}>
                <View style={[styles.featureIcon, { backgroundColor: f.color + '18' }]}>
                  <Ionicons name={f.icon} size={s(18)} color={f.color} />
                </View>
                <Text style={[styles.featureLabel, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
                  {f.label}
                </Text>
              </View>
            ))}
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

  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.xl },
  loginPrompt: { fontWeight: '400' },
  loginLink: { fontWeight: '800' },

  featuresRow: { flexDirection: 'row', justifyContent: 'space-around', paddingBottom: Spacing.md },
  featureItem: { alignItems: 'center', gap: Spacing.xs },
  featureIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  featureLabel: { fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' as const },
});

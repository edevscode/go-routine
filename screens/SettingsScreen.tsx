import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
import { type ThemePreference } from '../contexts/ThemeContext';

interface Props {
  scrollPadBottom: number;
  onChangePassword: () => void;
}

type ThemeColors = typeof Colors.light;

function SectionHeader({
  title,
  colors,
  s,
}: {
  title: string;
  colors: ThemeColors;
  s: (n: number) => number;
}) {
  return (
    <Text
      style={[
        styles.sectionHeader,
        { color: colors.textMuted, fontSize: s(FontSize.xs), marginTop: s(Spacing.md + 4) },
      ]}
    >
      {title}
    </Text>
  );
}

function SettingsRow({
  icon,
  label,
  sub,
  right,
  isLast,
  onPress,
  colors,
  s,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  right?: React.ReactNode;
  isLast?: boolean;
  onPress?: () => void;
  colors: ThemeColors;
  s: (n: number) => number;
}) {
  const content = (
    <View
      style={[
        styles.row,
        isLast
          ? { borderBottomWidth: 0 }
          : { borderBottomWidth: 1, borderBottomColor: colors.border },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={s(18)} color={colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>
          {label}
        </Text>
        {sub ? (
          <Text style={[styles.rowSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

export default function SettingsScreen({ scrollPadBottom, onChangePassword }: Props) {
  const { colors, preference, setPreference } = useColorScheme();
  const { s } = useScale();

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: s(Spacing.md + 4), paddingBottom: scrollPadBottom }}
    >
      {/* ── Appearance ───────────────────────────────── */}
      <SectionHeader title="APPEARANCE" colors={colors} s={s} />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
            <Ionicons name="contrast-outline" size={s(18)} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>
              Theme
            </Text>
            <Text style={[styles.rowSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
              Light, dark, or follow system
            </Text>
          </View>
          <View style={[styles.themeSegment, { backgroundColor: colors.surfaceAlt }]}>
            {(['light', 'system', 'dark'] as ThemePreference[]).map((p) => {
              const active = preference === p;
              const icon: keyof typeof Ionicons.glyphMap =
                p === 'light'
                  ? 'sunny-outline'
                  : p === 'dark'
                  ? 'moon-outline'
                  : 'phone-portrait-outline';
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.themeBtn, active && { backgroundColor: colors.surface }]}
                  onPress={() => setPreference(p)}
                  activeOpacity={0.7}
                >
                  <Ionicons name={icon} size={s(14)} color={active ? colors.primary : colors.textMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* ── Data & Account ───────────────────────────── */}
      <SectionHeader title="DATA & ACCOUNT" colors={colors} s={s} />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <SettingsRow
          icon="key-outline"
          label="Change Password"
          sub="Update your account password"
          colors={colors}
          s={s}
          right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          onPress={onChangePassword}
        />
        <SettingsRow
          icon="cloud-upload-outline"
          label="Cloud Sync"
          sub="Synced automatically with Supabase"
          isLast
          colors={colors}
          s={s}
          right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          onPress={() => Alert.alert('Cloud Sync', 'Your routines and habits sync automatically.')}
        />
      </View>

      {/* ── About ────────────────────────────────────── */}
      <SectionHeader title="ABOUT" colors={colors} s={s} />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <SettingsRow
          icon="information-circle-outline"
          label="Version"
          sub="1.0.0 (Build 1)"
          isLast
          colors={colors}
          s={s}
        />
      </View>

      <View style={{ height: s(Spacing.lg) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: Spacing.xs + 2,
    paddingHorizontal: 4,
  },

  card: {
    borderRadius: Radius.xl,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
  },

  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  rowLabel: { fontWeight: '700' },
  rowSub:   { fontWeight: '400', marginTop: 1 },

  themeSegment: {
    flexDirection: 'row',
    borderRadius: Radius.lg,
    padding: 3,
    gap: 2,
  },
  themeBtn: {
    width: 32,
    height: 28,
    borderRadius: Radius.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

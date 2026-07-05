import React, { useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type ThemePreference } from '../contexts/ThemeContext';
import { openBatteryOptimizationSettings } from '../utils/notifications';

interface Props {
  scrollPadBottom: number;
}

function fmtTime(h: number, m: number): string {
  const ampm = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 || 12;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

export default function SettingsScreen({ scrollPadBottom }: Props) {
  const { colors, preference, setPreference } = useColorScheme();
  const { s } = useScale();

  const [notifEnabled, setNotifEnabled] = useState(true);
  const [reminderHour, setReminderHour] = useState(8);
  const [reminderMin, setReminderMin]   = useState(30);
  const [showTimePicker, setShowTimePicker] = useState(false);

  function handleTimeChange(_: unknown, date?: Date) {
    setShowTimePicker(Platform.OS === 'ios');
    if (date) { setReminderHour(date.getHours()); setReminderMin(date.getMinutes()); }
  }

  function SectionHeader({ title }: { title: string }) {
    return (
      <Text style={[styles.sectionHeader, { color: colors.textMuted, fontSize: s(FontSize.xs), marginTop: s(Spacing.md + 4) }]}>
        {title}
      </Text>
    );
  }

  function SettingsRow({
    icon, label, sub, right, isLast, onPress,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    sub?: string;
    right?: React.ReactNode;
    isLast?: boolean;
    onPress?: () => void;
  }) {
    const content = (
      <View style={[styles.row, !isLast && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
        <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
          <Ionicons name={icon} size={s(18)} color={colors.textSecondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>{label}</Text>
          {sub ? (
            <Text style={[styles.rowSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>{sub}</Text>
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

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: s(Spacing.md + 4), paddingBottom: scrollPadBottom }}
    >
      {/* ── Appearance ───────────────────────────────── */}
      <SectionHeader title="APPEARANCE" />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
            <Ionicons name="contrast-outline" size={s(18)} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>Theme</Text>
            <Text style={[styles.rowSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>Light, dark, or follow system</Text>
          </View>
          <View style={[styles.themeSegment, { backgroundColor: colors.surfaceAlt }]}>
            {(['light', 'system', 'dark'] as ThemePreference[]).map((p) => {
              const active = preference === p;
              const icon: keyof typeof Ionicons.glyphMap =
                p === 'light' ? 'sunny-outline' : p === 'dark' ? 'moon-outline' : 'phone-portrait-outline';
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

      {/* ── Notifications ────────────────────────────── */}
      <SectionHeader title="NOTIFICATIONS" />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <SettingsRow
          icon="notifications-outline"
          label="Push Notifications"
          sub="Daily reminders & updates"
          right={
            <Switch
              value={notifEnabled}
              onValueChange={setNotifEnabled}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#fff"
            />
          }
        />
        <SettingsRow
          icon="alarm-outline"
          label="Daily Reminder"
          sub="Best time to check in"
          isLast={Platform.OS !== 'android'}
          right={
            <TouchableOpacity
              style={[styles.timePill, { backgroundColor: colors.primaryLight }]}
              onPress={() => setShowTimePicker(true)}
            >
              <Text style={[styles.timePillText, { color: colors.primary, fontSize: s(FontSize.sm) }]}>
                {fmtTime(reminderHour, reminderMin)}
              </Text>
              <Ionicons name="pencil" size={s(12)} color={colors.primary} />
            </TouchableOpacity>
          }
        />
        {Platform.OS === 'android' && (
          <SettingsRow
            icon="battery-charging-outline"
            label="Background Alarms"
            sub="Allow alarms when app is closed"
            isLast
            right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
            onPress={openBatteryOptimizationSettings}
          />
        )}
      </View>

      {/* ── Data & Account ───────────────────────────── */}
      <SectionHeader title="DATA & ACCOUNT" />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <SettingsRow
          icon="cloud-upload-outline"
          label="Cloud Sync"
          sub="Last backup: just now"
          right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          onPress={() => Alert.alert('Cloud Sync', 'Your data is synced automatically via Supabase.')}
        />
        <SettingsRow
          icon="share-outline"
          label="Export Data"
          sub="Download as CSV or JSON"
          isLast
          right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          onPress={() => Alert.alert('Export Data', 'Export feature coming soon.')}
        />
      </View>

      {/* ── About ────────────────────────────────────── */}
      <SectionHeader title="ABOUT" />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <SettingsRow
          icon="information-circle-outline"
          label="Version"
          sub="1.0.0 (Build 1)"
          isLast
        />
      </View>

      <View style={{ height: s(Spacing.lg) }} />

      {showTimePicker && (
        <DateTimePicker
          value={new Date(2024, 0, 1, reminderHour, reminderMin)}
          mode="time"
          is24Hour={false}
          onChange={handleTimeChange}
        />
      )}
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
    borderBottomWidth: 1,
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

  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
  },
  timePillText: { fontWeight: '700' },
});

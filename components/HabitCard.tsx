import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PERIODS, type Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { formatTime } from '../utils/notifications';

interface Props {
  routine: Routine;
  onCheckIn: (id: string) => void;
}

export default function HabitCard({ routine, onCheckIn }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const period = PERIODS.find((p) => p.key === routine.period);
  const accentColor = period?.color ?? colors.primary;
  const accentBg = period?.bg ?? colors.primaryLight;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, width: s(165) }]}>
      {/* Icon + XP row */}
      <View style={styles.topRow}>
        <View style={[styles.iconCircle, { backgroundColor: accentBg, width: s(42), height: s(42), borderRadius: s(21) }]}>
          <Ionicons name={(period?.icon ?? 'flash-outline') as any} size={s(20)} color={accentColor} />
        </View>
        <View style={[styles.xpBadge, { backgroundColor: colors.primaryLight }]}>
          <Text style={[styles.xpText, { color: colors.primary, fontSize: s(FontSize.xs) }]}>⚡ 50</Text>
        </View>
      </View>

      {/* Name */}
      <Text style={[styles.name, { color: colors.text, fontSize: s(FontSize.sm + 1) }]} numberOfLines={2}>
        {routine.text}
      </Text>

      {/* Sub-info */}
      <Text style={[styles.sub, { color: colors.textMuted, fontSize: s(FontSize.xs) }]} numberOfLines={1}>
        {routine.startTime ? formatTime(routine.startTime) : period?.label ?? 'Daily habit'}
      </Text>

      {/* Check-in button */}
      <TouchableOpacity
        style={[
          styles.btn,
          {
            backgroundColor: routine.completed ? colors.successLight : accentBg,
            borderColor: routine.completed ? colors.success : accentColor,
          },
        ]}
        onPress={() => onCheckIn(routine.id)}
        activeOpacity={0.75}
      >
        <Text style={[styles.btnText, { color: routine.completed ? colors.success : accentColor, fontSize: s(FontSize.xs) }]}>
          {routine.completed ? 'DONE  ✓' : 'CHECK IN'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginRight: Spacing.sm + 2,
    gap: Spacing.xs + 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  iconCircle: { alignItems: 'center', justifyContent: 'center' },
  xpBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  xpText: { fontWeight: '700' },
  name: { fontWeight: '700', lineHeight: 20 },
  sub: { fontWeight: '500' },
  btn: {
    marginTop: Spacing.xs,
    borderWidth: 1.5,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm - 1,
    alignItems: 'center',
  },
  btnText: { fontWeight: '800', letterSpacing: 0.6 },
});

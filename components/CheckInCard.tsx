import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type CheckIn } from '../types/checkin';

interface Props {
  checkIn: CheckIn;
  onCheckIn: (id: string) => void;
}

export default function CheckInCard({ checkIn, onCheckIn }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const done = checkIn.todayCount >= checkIn.targetCount;
  const pct  = Math.min(checkIn.todayCount / Math.max(checkIn.targetCount, 1), 1);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>

      {/* Icon + XP badge */}
      <View style={styles.topRow}>
        <View style={[
          styles.iconCircle,
          { backgroundColor: checkIn.bgColor, width: s(44), height: s(44), borderRadius: s(22) },
        ]}>
          <Ionicons
            name={checkIn.icon as keyof typeof Ionicons.glyphMap}
            size={s(22)}
            color={checkIn.color}
          />
        </View>
        <View style={[styles.xpBadge, { backgroundColor: checkIn.color + '18' }]}>
          <Ionicons name="flash" size={s(10)} color={checkIn.color} />
          <Text style={[styles.xpText, { color: checkIn.color, fontSize: s(FontSize.xs - 1) }]}>
            {checkIn.xpPerLog * checkIn.todayCount}
          </Text>
        </View>
      </View>

      {/* Name */}
      <Text
        style={[styles.name, { color: colors.text, fontSize: s(FontSize.base) }]}
        numberOfLines={1}
      >
        {checkIn.name}
      </Text>

      {/* Progress label */}
      <Text style={[styles.progress, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
        {checkIn.todayCount}/{checkIn.targetCount}{checkIn.description ? ` ${checkIn.description}` : ''}
      </Text>

      {/* Progress bar */}
      <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
        <View style={[
          styles.barFill,
          { backgroundColor: checkIn.color, width: `${Math.round(pct * 100)}%` as `${number}%` },
        ]} />
      </View>

      {/* Check-in button */}
      <TouchableOpacity
        style={[
          styles.btn,
          {
            borderColor:     done ? 'transparent' : checkIn.color + '60',
            backgroundColor: done ? checkIn.color + '18' : 'transparent',
          },
        ]}
        onPress={() => { if (!done) onCheckIn(checkIn.id); }}
        activeOpacity={done ? 1 : 0.7}
        disabled={done}
      >
        <Text style={[styles.btnText, { color: checkIn.color, fontSize: s(FontSize.xs) }]}>
          {done ? 'DONE ✓' : 'CHECK IN'}
        </Text>
      </TouchableOpacity>

    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    gap: Spacing.xs,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  iconCircle: { alignItems: 'center', justifyContent: 'center' },
  xpBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    paddingHorizontal: 6, paddingVertical: 3, borderRadius: 99,
  },
  xpText: { fontWeight: '800' },
  name: { fontWeight: '700' },
  progress: { fontWeight: '500' },
  barTrack: { height: 4, borderRadius: 99, overflow: 'hidden' },
  barFill:  { height: '100%', borderRadius: 99 },
  btn: {
    borderWidth: 1.5,
    borderRadius: 99,
    paddingVertical: Spacing.xs + 2,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  btnText: { fontWeight: '800', letterSpacing: 0.5 },
});

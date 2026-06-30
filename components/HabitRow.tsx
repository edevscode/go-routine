import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  routine: Routine;
  habitStyle: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string };
  weekDates: Date[];
  todayStr: string;
  onToggleDay: (id: string, dateStr: string) => void;
  onDelete: (id: string) => void;
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getStreak(history: string[], todayStr: string): number {
  const histSet = new Set(history);
  let streak = 0;
  const d = new Date(todayStr);
  while (histSet.has(toDateStr(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export default function HabitRow({ routine, habitStyle, weekDates, todayStr, onToggleDay, onDelete }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const history = routine.completionHistory ?? [];
  const streak = getStreak(history, todayStr);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {/* ── Top row: icon + name + menu ── */}
      <View style={styles.topRow}>
        <View style={[styles.iconCircle, { backgroundColor: habitStyle.bg, width: s(44), height: s(44), borderRadius: s(22) }]}>
          <Ionicons name={habitStyle.icon} size={s(22)} color={habitStyle.color} />
        </View>

        <View style={styles.nameCol}>
          <Text style={[styles.habitName, { color: colors.text, fontSize: s(FontSize.base) }]} numberOfLines={1}>
            {routine.text}
          </Text>
          {streak > 0 ? (
            <View style={styles.streakRow}>
              <Ionicons name="flame" size={s(12)} color="#EF4444" />
              <Text style={[styles.streakText, { fontSize: s(FontSize.xs) }]}>
                {streak} DAY STREAK
              </Text>
            </View>
          ) : (
            <View style={styles.streakRow}>
              <Ionicons name="star-outline" size={s(12)} color={colors.textMuted} />
              <Text style={[styles.noStreakText, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                START STREAK
              </Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          onPress={() => onDelete(routine.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="ellipsis-vertical" size={s(18)} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* ── Weekly dots ── */}
      <View style={styles.weekRow}>
        {weekDates.map((date, i) => {
          const ds = toDateStr(date);
          const isToday = ds === todayStr;
          const isFuture = date > new Date(todayStr);
          const isDone = history.includes(ds);

          return (
            <View key={i} style={styles.dayCol}>
              <Text
                style={[
                  styles.dayLabel,
                  {
                    color: isToday ? colors.primary : colors.textMuted,
                    fontSize: s(FontSize.xs - 1),
                    fontWeight: isToday ? '700' : '400',
                  },
                ]}
              >
                {DAY_LABELS[i]}
              </Text>
              <TouchableOpacity
                onPress={!isFuture ? () => onToggleDay(routine.id, ds) : undefined}
                disabled={isFuture}
                activeOpacity={0.7}
                style={[
                  styles.dayCircle,
                  {
                    width: s(30),
                    height: s(30),
                    borderRadius: s(15),
                    borderWidth: 2,
                    borderColor: isDone
                      ? colors.primary
                      : isFuture
                      ? colors.border
                      : colors.border,
                    backgroundColor: isDone && !isToday ? colors.primary : 'transparent',
                  },
                ]}
              >
                {isDone && (
                  <Ionicons
                    name="checkmark"
                    size={s(14)}
                    color={isToday ? colors.primary : '#fff'}
                  />
                )}
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
  iconCircle: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  nameCol: { flex: 1 },
  habitName: { fontWeight: '700', letterSpacing: -0.2 },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  streakText: { fontWeight: '700', color: '#EF4444', letterSpacing: 0.5 },
  noStreakText: { fontWeight: '600', letterSpacing: 0.5 },

  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 6 },
  dayLabel: { textTransform: 'uppercase' },
  dayCircle: { alignItems: 'center', justifyContent: 'center' },
});

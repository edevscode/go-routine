import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type CheckIn } from '../types/checkin';

interface Props {
  checkIn: CheckIn;
  weekDates: Date[];
  todayStr: string;
  onCheckIn: (id: string) => void; // log a tap for today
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
  const set = new Set(history);
  let streak = 0;
  const d = new Date(todayStr + 'T00:00:00');
  while (set.has(toDateStr(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export default function CheckInHabitRow({ checkIn, weekDates, todayStr, onCheckIn, onDelete }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const history = checkIn.completionHistory;
  const streak  = getStreak(history, todayStr);
  const todayDone = checkIn.todayCount >= checkIn.targetCount;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>

      {/* ── Top row: icon + name + streak + menu ── */}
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

        <View style={styles.nameCol}>
          <Text style={[styles.habitName, { color: colors.text, fontSize: s(FontSize.base) }]} numberOfLines={1}>
            {checkIn.name}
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
          onPress={() => onDelete(checkIn.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="ellipsis-vertical" size={s(18)} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* ── Weekly dots ── */}
      <View style={styles.weekRow}>
        {weekDates.map((date, i) => {
          const ds       = toDateStr(date);
          const isToday  = ds === todayStr;
          const isFuture = date > new Date(todayStr + 'T23:59:59');
          const isDone   = isToday ? todayDone : history.includes(ds);

          return (
            <View key={i} style={styles.dayCol}>
              <Text style={[
                styles.dayLabel,
                {
                  color:      isToday ? checkIn.color : colors.textMuted,
                  fontSize:   s(FontSize.xs - 1),
                  fontWeight: isToday ? '700' : '400',
                },
              ]}>
                {DAY_LABELS[i]}
              </Text>

              <TouchableOpacity
                onPress={isToday && !todayDone ? () => onCheckIn(checkIn.id) : undefined}
                disabled={isFuture || (isToday && todayDone) || !isToday}
                activeOpacity={0.7}
                style={[
                  styles.dayCircle,
                  {
                    width:           s(30),
                    height:          s(30),
                    borderRadius:    s(15),
                    borderWidth:     2,
                    borderColor:     isDone ? checkIn.color : isFuture ? colors.border : colors.border,
                    backgroundColor: isDone ? (isToday ? 'transparent' : checkIn.color) : 'transparent',
                  },
                ]}
              >
                {isDone && (
                  <Ionicons
                    name="checkmark"
                    size={s(14)}
                    color={isToday ? checkIn.color : '#fff'}
                  />
                )}
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      {/* ── Today progress hint (if not yet done) ── */}
      {!todayDone && (
        <View style={styles.progressHint}>
          <Text style={[styles.progressText, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
            {checkIn.todayCount}/{checkIn.targetCount}
            {checkIn.description ? ` ${checkIn.description}` : ''} today
          </Text>
          <TouchableOpacity
            style={[styles.quickLogBtn, { backgroundColor: checkIn.color + '18', borderColor: checkIn.color + '50' }]}
            onPress={() => onCheckIn(checkIn.id)}
          >
            <Ionicons name="add" size={s(13)} color={checkIn.color} />
            <Text style={[styles.quickLogText, { color: checkIn.color, fontSize: s(FontSize.xs) }]}>
              CHECK IN
            </Text>
          </TouchableOpacity>
        </View>
      )}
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

  progressHint: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: Spacing.sm, paddingTop: Spacing.sm,
    borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.05)',
  },
  progressText: { fontWeight: '500' },
  quickLogBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    borderWidth: 1.5, borderRadius: 99,
    paddingHorizontal: Spacing.sm, paddingVertical: 4,
  },
  quickLogText: { fontWeight: '800', letterSpacing: 0.4 },
});

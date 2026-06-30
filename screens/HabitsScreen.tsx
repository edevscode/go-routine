import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HabitRow from '../components/HabitRow';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';

interface Props {
  routines: Routine[];
  scrollPadBottom: number;
  onToggleDay: (id: string, dateStr: string) => void;
  onDelete: (id: string) => void;
  onAddPress: () => void;
}

const HABIT_STYLES: Array<{ icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = [
  { icon: 'water-outline', color: '#10B981', bg: '#D1FAE5' },
  { icon: 'person-outline', color: '#EF4444', bg: '#FEE2E2' },
  { icon: 'book-outline', color: '#3B82F6', bg: '#DBEAFE' },
  { icon: 'leaf-outline', color: '#22C55E', bg: '#DCFCE7' },
  { icon: 'barbell-outline', color: '#F59E0B', bg: '#FEF3C7' },
  { icon: 'heart-outline', color: '#EC4899', bg: '#FCE7F3' },
  { icon: 'cafe-outline', color: '#8B5CF6', bg: '#EDE9FE' },
  { icon: 'bicycle-outline', color: '#06B6D4', bg: '#CFFAFE' },
];

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getWeekDates(): Date[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dow = today.getDay(); // 0=Sun
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMon);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function getWeekRange(dates: Date[]): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const first = dates[0];
  const last = dates[6];
  return `${months[first.getMonth()]} ${first.getDate()} - ${last.getDate()}`;
}

export default function HabitsScreen({ routines, scrollPadBottom, onToggleDay, onDelete, onAddPress }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const todayStr = toDateStr(new Date());
  const weekDates = getWeekDates();
  const weekRange = getWeekRange(weekDates);

  // ── Monthly mastery ──────────────────────────────────────────────────────────
  const today = new Date();
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const daysElapsed = today.getDate();
  const monthCompletions = routines.reduce(
    (sum, r) => sum + (r.completionHistory ?? []).filter((d) => d.startsWith(thisMonth)).length,
    0,
  );
  const monthMax = routines.length * daysElapsed;
  const monthPct = monthMax === 0 ? 0 : Math.round((monthCompletions / monthMax) * 100);

  function getMasteryText(): string {
    if (routines.length === 0) return 'Add your first habit to start tracking!';
    if (monthPct >= 86) return 'Incredible! You\'re crushing it this month!';
    if (monthPct >= 61) return 'You\'re on track to beat last month\'s record!';
    if (monthPct >= 31) return 'Great progress! You\'re building momentum.';
    return 'You\'re just getting started. Keep going!';
  }

  // ── Weekly flow ──────────────────────────────────────────────────────────────
  const MAX_BAR_H = 56;
  const weekCompletions = weekDates.map((date) => {
    const ds = toDateStr(date);
    return routines.filter((r) => (r.completionHistory ?? []).includes(ds)).length;
  });
  const maxDay = Math.max(1, ...weekCompletions);

  // ── Stats ────────────────────────────────────────────────────────────────────
  const totalCompletions = routines.reduce((s, r) => s + (r.completionHistory ?? []).length, 0);
  const focusScore = totalCompletions * 10 + routines.filter((r) => r.completed).length * 5;
  const level = Math.floor(focusScore / 100) + 1;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: scrollPadBottom }}
    >
      <View style={{ paddingHorizontal: s(Spacing.md + 4) }}>

        {/* ── Monthly Mastery Card ─────────────────────────────── */}
        <View style={[styles.masteryCard, { backgroundColor: colors.primary }]}>
          <View style={styles.masteryLeft}>
            <Text style={[styles.masteryLabel, { fontSize: s(FontSize.xs) }]}>MONTHLY MASTERY</Text>
            <Text style={[styles.masteryPct, { fontSize: s(FontSize.xxxl + 6) }]}>{monthPct}%</Text>

            {/* White bar */}
            <View style={styles.masteryBarTrack}>
              <View style={[styles.masteryBarFill, { width: `${monthPct}%` as `${number}%` }]} />
            </View>

            <Text style={[styles.masteryText, { fontSize: s(FontSize.sm - 1) }]}>{getMasteryText()}</Text>
          </View>

          <View style={styles.masteryBadge}>
            <Ionicons name="trophy-outline" size={s(26)} color="rgba(255,255,255,0.9)" />
          </View>
        </View>

        {/* ── Weekly Flow ──────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
            Weekly Flow
          </Text>
          <Text style={[styles.weekRange, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
            {weekRange}
          </Text>
        </View>

        <View style={[styles.flowCard, { backgroundColor: colors.surface }]}>
          <View style={styles.barsRow}>
            {weekDates.map((date, i) => {
              const ds = toDateStr(date);
              const isToday = ds === todayStr;
              const barH = (weekCompletions[i] / maxDay) * MAX_BAR_H;
              return (
                <View key={i} style={styles.barCol}>
                  <View style={styles.barArea}>
                    {weekCompletions[i] > 0 && (
                      <View
                        style={[
                          styles.bar,
                          {
                            height: Math.max(barH, 6),
                            backgroundColor: isToday ? colors.primary : colors.primaryLight,
                          },
                        ]}
                      />
                    )}
                  </View>
                  <Text
                    style={[
                      styles.barLabel,
                      {
                        color: isToday ? colors.primary : colors.textMuted,
                        fontSize: s(FontSize.xs - 1),
                        fontWeight: isToday ? '700' : '400',
                      },
                    ]}
                  >
                    {DAY_LABELS[i]}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* ── Daily Habits ─────────────────────────────────────── */}
        <View style={[styles.sectionHeader, { marginTop: s(Spacing.md) }]}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
            Daily Habits
          </Text>
          <TouchableOpacity style={styles.addBtn} onPress={onAddPress}>
            <Ionicons name="add-circle-outline" size={s(16)} color={colors.primary} />
            <Text style={[styles.addBtnText, { color: colors.primary, fontSize: s(FontSize.sm - 1) }]}>
              ADD HABIT
            </Text>
          </TouchableOpacity>
        </View>

        {routines.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="add-circle-outline" size={s(48)} color={colors.border} />
            <Text style={[styles.emptyTitle, { color: colors.text, fontSize: s(FontSize.md) }]}>
              No habits yet
            </Text>
            <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              Tap ADD HABIT to start your streak.
            </Text>
          </View>
        ) : (
          routines.map((routine, idx) => (
            <HabitRow
              key={routine.id}
              routine={routine}
              habitStyle={HABIT_STYLES[idx % HABIT_STYLES.length]}
              weekDates={weekDates}
              todayStr={todayStr}
              onToggleDay={onToggleDay}
              onDelete={onDelete}
            />
          ))
        )}

        {/* ── Stats Cards ──────────────────────────────────────── */}
        {routines.length > 0 && (
          <View style={styles.statsRow}>
            <View style={[styles.statCard, { backgroundColor: colors.surface }]}>
              <View style={[styles.statIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="pulse-outline" size={s(20)} color={colors.primary} />
              </View>
              <Text style={[styles.statLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                FOCUS SCORE
              </Text>
              <Text style={[styles.statValue, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
                {focusScore}
              </Text>
            </View>

            <View style={[styles.statCard, { backgroundColor: colors.surface }]}>
              <View style={[styles.statIcon, { backgroundColor: '#DCFCE7' }]}>
                <Ionicons name="flash-outline" size={s(20)} color="#22C55E" />
              </View>
              <Text style={[styles.statLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                NEXT LEVEL
              </Text>
              <Text style={[styles.statValue, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
                Level {level}
              </Text>
            </View>
          </View>
        )}

      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Mastery card
  masteryCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  masteryLeft: { flex: 1 },
  masteryLabel: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', letterSpacing: 1.2, marginBottom: 4 },
  masteryPct: { color: '#fff', fontWeight: '900', letterSpacing: -2, lineHeight: 48, marginBottom: Spacing.sm },
  masteryBarTrack: {
    height: 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden', marginBottom: Spacing.sm,
  },
  masteryBarFill: { height: '100%', backgroundColor: '#fff', borderRadius: 99 },
  masteryText: { color: 'rgba(255,255,255,0.85)', fontWeight: '400', lineHeight: 18 },
  masteryBadge: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },

  // Section headers
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3 },
  weekRange: { fontWeight: '400' },

  // Weekly flow
  flowCard: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  barsRow: { flexDirection: 'row', height: 88, alignItems: 'flex-end', justifyContent: 'space-around' },
  barCol: { alignItems: 'center', gap: 6, flex: 1 },
  barArea: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '50%', maxWidth: 28, borderRadius: 6 },
  barLabel: { textTransform: 'uppercase' },

  // Add habit btn
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnText: { fontWeight: '800', letterSpacing: 0.8 },

  // Empty
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyTitle: { fontWeight: '700' },
  emptyText: { fontWeight: '400', textAlign: 'center' },

  // Stats
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  statCard: {
    flex: 1, borderRadius: Radius.xl, padding: Spacing.md,
    alignItems: 'center', gap: Spacing.xs,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
  },
  statIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  statLabel: { fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  statValue: { fontWeight: '800', letterSpacing: -0.5 },
});

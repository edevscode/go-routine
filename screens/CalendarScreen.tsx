import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine } from '../types/routine';

interface Props {
  routines: Routine[];
  scrollPadBottom: number;
}

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const MONTH_ABBR = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const DAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const HABIT_STYLES: Array<{ icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = [
  { icon: 'water-outline',    color: '#10B981', bg: '#D1FAE5' },
  { icon: 'person-outline',   color: '#EF4444', bg: '#FEE2E2' },
  { icon: 'book-outline',     color: '#3B82F6', bg: '#DBEAFE' },
  { icon: 'leaf-outline',     color: '#22C55E', bg: '#DCFCE7' },
  { icon: 'barbell-outline',  color: '#F59E0B', bg: '#FEF3C7' },
  { icon: 'heart-outline',    color: '#EC4899', bg: '#FCE7F3' },
  { icon: 'cafe-outline',     color: '#8B5CF6', bg: '#EDE9FE' },
  { icon: 'bicycle-outline',  color: '#06B6D4', bg: '#CFFAFE' },
];

function toDateStr(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function getDaysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

type CalCell = { day: number; month: number; year: number; current: boolean };

function buildCalendar(year: number, month: number): CalCell[][] {
  const firstDow = new Date(year, month, 1).getDay(); // 0=Sun
  const daysThis = getDaysInMonth(year, month);
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear  = month === 0 ? year - 1 : year;
  const daysLast  = getDaysInMonth(prevYear, prevMonth);
  const nextMonth = month === 11 ? 0 : month + 1;
  const nextYear  = month === 11 ? year + 1 : year;

  const cells: CalCell[] = [];

  for (let i = firstDow - 1; i >= 0; i--)
    cells.push({ day: daysLast - i, month: prevMonth, year: prevYear, current: false });

  for (let d = 1; d <= daysThis; d++)
    cells.push({ day: d, month, year, current: true });

  let nextDay = 1;
  while (cells.length % 7 !== 0)
    cells.push({ day: nextDay++, month: nextMonth, year: nextYear, current: false });

  const weeks: CalCell[][] = [];
  for (let i = 0; i < cells.length; i += 7)
    weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export default function CalendarScreen({ routines, scrollPadBottom }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const now = new Date();
  const [viewYear,  setViewYear]  = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selDay,    setSelDay]    = useState(now.getDate());
  const [selMonth,  setSelMonth]  = useState(now.getMonth());
  const [selYear,   setSelYear]   = useState(now.getFullYear());

  const todayStr = toDateStr(now.getFullYear(), now.getMonth(), now.getDate());
  const selStr   = toDateStr(selYear, selMonth, selDay);
  const weeks    = buildCalendar(viewYear, viewMonth);

  function prevMonth() {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); }
    else setViewMonth((m) => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); }
    else setViewMonth((m) => m + 1);
  }
  function selectCell(cell: CalCell) {
    setSelDay(cell.day); setSelMonth(cell.month); setSelYear(cell.year);
    if (!cell.current) {
      setViewYear(cell.year); setViewMonth(cell.month);
    }
  }

  function getCount(cell: CalCell): number {
    const ds = toDateStr(cell.year, cell.month, cell.day);
    return routines.filter((r) => (r.completionHistory ?? []).includes(ds)).length;
  }

  const achievements = routines
    .map((r, i) => ({ routine: r, idx: i }))
    .filter(({ routine }) => (routine.completionHistory ?? []).includes(selStr));

  const selDateLabel = `${MONTH_ABBR[selMonth]} ${selDay}`;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: scrollPadBottom, paddingHorizontal: s(Spacing.md + 4) }}
    >
      {/* ── Month header ─────────────────────────────────── */}
      <View style={styles.monthHeader}>
        <Text style={[styles.monthTitle, { color: colors.text, fontSize: s(FontSize.xxl + 2) }]}>
          {MONTHS[viewMonth]} {viewYear}
        </Text>
        <View style={styles.monthNav}>
          <TouchableOpacity onPress={prevMonth} style={[styles.navBtn, { backgroundColor: colors.surface }]}>
            <Ionicons name="chevron-back" size={s(18)} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={nextMonth} style={[styles.navBtn, { backgroundColor: colors.surface }]}>
            <Ionicons name="chevron-forward" size={s(18)} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Calendar grid ────────────────────────────────── */}
      <View style={[styles.calCard, { backgroundColor: colors.surface }]}>
        {/* Day headers */}
        <View style={styles.weekRow}>
          {DAY_HEADERS.map((d, i) => (
            <View key={i} style={styles.dayCell}>
              <Text style={[styles.dayHeader, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>{d}</Text>
            </View>
          ))}
        </View>

        {/* Weeks */}
        {weeks.map((week, wi) => (
          <View key={wi} style={styles.weekRow}>
            {week.map((cell, di) => {
              const ds = toDateStr(cell.year, cell.month, cell.day);
              const isToday = ds === todayStr;
              const isSel   = ds === selStr;
              const count   = cell.current ? getCount(cell) : 0;
              const dotColor = isToday ? '#fff' : '#22C55E';

              return (
                <TouchableOpacity
                  key={di}
                  style={styles.dayCell}
                  onPress={() => selectCell(cell)}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.dayInner,
                      {
                        width: s(36), height: s(36), borderRadius: s(8),
                        backgroundColor: isToday
                          ? colors.primary
                          : isSel && !isToday
                          ? colors.primaryLight
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayNum,
                        {
                          fontSize: s(FontSize.base - 1),
                          color: isToday
                            ? '#fff'
                            : !cell.current
                            ? colors.border
                            : isSel
                            ? colors.primary
                            : colors.text,
                          fontWeight: isToday || isSel ? '700' : '400',
                        },
                      ]}
                    >
                      {cell.day}
                    </Text>

                    {/* Dots */}
                    {count > 0 && (
                      <View style={styles.dotsRow}>
                        {Array.from({ length: Math.min(count, 4) }).map((_, di2) => (
                          <View
                            key={di2}
                            style={[styles.dot, { backgroundColor: dotColor, width: s(4), height: s(4), borderRadius: s(2) }]}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      {/* ── Daily Achievements ───────────────────────────── */}
      <View style={styles.achHeader}>
        <Text style={[styles.achTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
          Daily Achievements
        </Text>
        <View style={[styles.dateBadge, { backgroundColor: colors.primaryLight }]}>
          <Text style={[styles.dateBadgeText, { color: colors.primary, fontSize: s(FontSize.xs) }]}>
            {selDateLabel}
          </Text>
        </View>
      </View>

      {achievements.length === 0 ? (
        <View style={styles.emptyAch}>
          <Ionicons name="calendar-outline" size={s(40)} color={colors.border} />
          <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
            No completions on {selDateLabel}.
          </Text>
        </View>
      ) : (
        achievements.map(({ routine, idx }) => {
          const style = HABIT_STYLES[idx % HABIT_STYLES.length];
          const xp = 50;
          const period = routine.period ?? null;
          const sub = period
            ? `Completed · ${period.charAt(0).toUpperCase() + period.slice(1)}`
            : 'Completed';

          return (
            <View key={routine.id} style={[styles.achCard, { backgroundColor: colors.surface }]}>
              <View style={[styles.achIcon, { backgroundColor: style.bg, width: s(48), height: s(48), borderRadius: s(24) }]}>
                <Ionicons name={style.icon} size={s(22)} color={style.color} />
              </View>
              <View style={styles.achContent}>
                <Text style={[styles.achName, { color: colors.text, fontSize: s(FontSize.base) }]}>
                  {routine.text}
                </Text>
                <Text style={[styles.achSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
                  {sub}
                </Text>
              </View>
              <Text style={[styles.xpText, { color: '#22C55E', fontSize: s(FontSize.md) }]}>
                +{xp} XP
              </Text>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    marginTop: Spacing.xs,
  },
  monthTitle: { fontWeight: '800', letterSpacing: -0.5 },
  monthNav: { flexDirection: 'row', gap: Spacing.xs },
  navBtn: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2,
  },

  calCard: {
    borderRadius: Radius.xl,
    padding: Spacing.sm,
    marginBottom: Spacing.lg,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 3,
  },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: Spacing.xs },
  dayHeader: { fontWeight: '600', letterSpacing: 0.5 },
  dayInner: { alignItems: 'center', justifyContent: 'flex-start', paddingTop: 4 },
  dayNum: { lineHeight: 18 },
  dotsRow: { flexDirection: 'row', gap: 2, marginTop: 2 },
  dot: {},

  achHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  achTitle: { fontWeight: '800', letterSpacing: -0.3 },
  dateBadge: { paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs, borderRadius: Radius.full },
  dateBadgeText: { fontWeight: '700', letterSpacing: 0.8 },

  achCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  achIcon: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  achContent: { flex: 1 },
  achName: { fontWeight: '700', marginBottom: 2 },
  achSub: { fontWeight: '400' },
  xpText: { fontWeight: '800' },

  emptyAch: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyText: { fontWeight: '400', textAlign: 'center' },
});

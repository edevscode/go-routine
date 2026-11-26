import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine } from '../types/routine';

interface Props {
  routines: Routine[];
  scrollPadBottom: number;
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function toDs(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmtShort(ds: string): string {
  const d = new Date(ds + 'T00:00:00');
  return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getDate();
}
function daysSpan(a: string, b: string): number {
  return Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000) + 1;
}

function getAllDates(routines: Routine[]): Set<string> {
  const s = new Set<string>();
  routines.forEach((r) => (r.completionHistory ?? []).forEach((d) => s.add(d)));
  return s;
}
function getCurrentStreak(dates: Set<string>): number {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  // Count streak ending today OR yesterday (matches SQL get_current_streak so mornings don't reset to 0)
  if (!dates.has(toDs(d))) {
    d.setDate(d.getDate() - 1);
    if (!dates.has(toDs(d))) return 0;
  }
  let n = 0;
  while (dates.has(toDs(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function getBestStreak(dates: Set<string>): number {
  if (!dates.size) return 0;
  const sorted = [...dates].sort();
  let best = 1, curr = 1;
  for (let i = 1; i < sorted.length; i++) {
    const pd = new Date(sorted[i - 1] + 'T00:00:00'); pd.setDate(pd.getDate() + 1);
    if (toDs(pd) === sorted[i]) { curr++; if (curr > best) best = curr; } else curr = 1;
  }
  return best;
}

interface StreakRecord { start: string; end: string; days: number; ongoing: boolean }
function getStreakHistory(dates: Set<string>): StreakRecord[] {
  if (!dates.size) return [];
  const sorted = [...dates].sort();
  const todayDate = new Date(); todayDate.setHours(0, 0, 0, 0);
  const today = toDs(todayDate);
  const yestDate = new Date(todayDate); yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = toDs(yestDate);
  const recs: StreakRecord[] = [];
  let start = sorted[0], prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const pd = new Date(prev + 'T00:00:00'); pd.setDate(pd.getDate() + 1);
    if (toDs(pd) === sorted[i]) { prev = sorted[i]; }
    else { recs.push({ start, end: prev, days: daysSpan(start, prev), ongoing: false }); start = sorted[i]; prev = sorted[i]; }
  }
  recs.push({ start, end: prev, days: daysSpan(start, prev), ongoing: prev === today || prev === yesterday });
  return recs.sort((a, b) => b.end.localeCompare(a.end)).slice(0, 5);
}

function buildSmooth(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return pts.length ? `M ${pts[0].x} ${pts[0].y}` : '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1], p1 = pts[i], cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y} ${cx} ${p1.y} ${p1.x} ${p1.y}`;
  }
  return d;
}

const LEVEL_TITLES = ['Beginner', 'Apprentice', 'Practitioner', 'Expert', 'Master', 'Grandmaster'];
function getLevelTitle(lv: number): string {
  return LEVEL_TITLES[Math.min(Math.floor((lv - 1) / 4), LEVEL_TITLES.length - 1)];
}

const HEATMAP_COLORS = ['#EBEBF8', '#C4C2EE', '#8F8CD9', '#5A57C8', '#3636AA'];

interface Milestone { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; name: string; desc: string; check: (s: MilestoneStats) => boolean }
interface MilestoneStats { totalRoutines: number; bestStreak: number; totalCompletions: number; hasMorningCompletion: boolean }
const MILESTONES: Milestone[] = [
  { icon: 'flag-outline',    color: '#10B981', bg: '#D1FAE5', name: 'First Step',     desc: 'Add a routine',      check: (s) => s.totalRoutines >= 1 },
  { icon: 'sunny-outline',   color: '#F59E0B', bg: '#FEF3C7', name: 'Early Bird',     desc: 'Morning routine',    check: (s) => s.hasMorningCompletion },
  { icon: 'flame',           color: '#EF4444', bg: '#FEE2E2', name: '7-Day Streak',   desc: 'One week!',          check: (s) => s.bestStreak >= 7 },
  { icon: 'trophy-outline',  color: '#8B5CF6', bg: '#EDE9FE', name: '30-Day Streak',  desc: 'One month!',         check: (s) => s.bestStreak >= 30 },
  { icon: 'flash-outline',   color: '#3B82F6', bg: '#DBEAFE', name: 'Deep Focus',     desc: '5+ completions',     check: (s) => s.totalCompletions >= 5 },
  { icon: 'star-outline',    color: '#EC4899', bg: '#FCE7F3', name: 'Power User',     desc: '10+ routines',       check: (s) => s.totalRoutines >= 10 },
];

export default function StatsScreen({ routines, scrollPadBottom }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const { width } = useWindowDimensions();
  const [perfView, setPerfView] = useState<'weekly' | 'monthly'>('weekly');
  const [showAllMilestones, setShowAllMilestones] = useState(false);

  const dateCountMap = useMemo(() => {
    const map = new Map<string, number>();
    routines.forEach((r) => {
      (r.completionHistory ?? []).forEach((d) => {
        map.set(d, (map.get(d) ?? 0) + 1);
      });
    });
    return map;
  }, [routines]);

  const allDates = useMemo(() => getAllDates(routines), [routines]);
  const currentStreak = useMemo(() => getCurrentStreak(allDates), [allDates]);
  const bestStreak    = useMemo(() => getBestStreak(allDates), [allDates]);
  const streakHistory = useMemo(() => getStreakHistory(allDates), [allDates]);

  const totalCompletions = routines.reduce((n, r) => n + (r.completionHistory ?? []).length, 0);
  const totalXP  = totalCompletions * 50;
  const level    = Math.floor(totalXP / 300) + 1;
  const xpInLv   = totalXP % 300;
  const levelPct = xpInLv / 300;
  const title    = getLevelTitle(level);

  const hasMorningCompletion = useMemo(
    () => routines.some((r) => r.period === 'morning' && (r.completionHistory ?? []).length > 0),
    [routines],
  );
  const mStats: MilestoneStats = {
    totalRoutines: routines.length,
    bestStreak,
    totalCompletions,
    hasMorningCompletion,
  };

  // Real average daily completions across active days + real peak period
  const avgDailyFocus = useMemo(() => {
    if (totalCompletions === 0 || allDates.size === 0) return '—';
    return `${(totalCompletions / allDates.size).toFixed(1)} / day`;
  }, [totalCompletions, allDates.size]);

  const peakEfficiency = useMemo(() => {
    if (totalCompletions === 0) return '—';
    const counts: Record<string, number> = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };
    routines.forEach((r) => {
      const n = (r.completionHistory ?? []).length;
      if (n === 0) return;
      if (r.period === 'morning') counts.Morning += n;
      else if (r.period === 'afternoon') counts.Afternoon += n;
      else if (r.period === 'evening') counts.Evening += n;
      else if (r.period === 'night') counts.Night += n;
    });
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best && best[1] > 0 ? best[0] : 'Anytime';
  }, [routines, totalCompletions]);

  // ── Focus Performance chart data (Weekly: Mon-Sun; Monthly: 4 rolling 7-day buckets) ──
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dow = today.getDay();
  const monday = new Date(today); monday.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  const todayDow = dow === 0 ? 6 : dow - 1;

  const { chartValues, chartLabels, highlightIdx } = useMemo(() => {
    if (perfView === 'weekly') {
      const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const values = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday); d.setDate(monday.getDate() + i);
        return dateCountMap.get(toDs(d)) ?? 0;
      });
      return { chartValues: values, chartLabels: labels, highlightIdx: todayDow };
    }

    // Monthly view: 4 consecutive weeks ending this week (W1..W4)
    const labels: string[] = [];
    const values: number[] = [];
    for (let w = 3; w >= 0; w--) {
      const start = new Date(monday);
      start.setDate(monday.getDate() - w * 7);
      let sum = 0;
      for (let d = 0; d < 7; d++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + d);
        sum += dateCountMap.get(toDs(dt)) ?? 0;
      }
      labels.push(fmtShort(toDs(start)));
      values.push(sum);
    }
    return { chartValues: values, chartLabels: labels, highlightIdx: 3 };
  }, [perfView, dateCountMap, monday.getTime(), todayDow]);

  const outerPad = s(Spacing.md + 4) * 2;
  const cardPad  = s(Spacing.md) * 2;
  const chartW   = width - outerPad - cardPad;
  const chartH   = s(100);
  const maxCnt   = Math.max(1, ...chartValues);
  const denom    = Math.max(1, chartValues.length - 1);

  const pts = chartValues.map((v, i) => ({
    x: (i / denom) * chartW,
    y: chartH - (v / maxCnt) * (chartH * 0.8) - chartH * 0.1,
  }));
  const linePath = buildSmooth(pts);
  const areaPath = linePath + ` L ${pts[pts.length - 1].x} ${chartH} L ${pts[0].x} ${chartH} Z`;

  // ── Daily Activity heatmap (12 full weeks ending THIS week so today is always visible) ──
  const WEEKS = 12;
  const heatGrid = useMemo(() => {
    const start = new Date(monday);
    start.setDate(monday.getDate() - (WEEKS - 1) * 7);
    const grid: { count: number; dateStr: string }[][] = [];
    for (let w = 0; w < WEEKS; w++) {
      const col: { count: number; dateStr: string }[] = [];
      for (let d = 0; d < 7; d++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + w * 7 + d);
        const ds = toDs(dt);
        col.push({ count: dateCountMap.get(ds) ?? 0, dateStr: ds });
      }
      grid.push(col);
    }
    return grid;
  }, [dateCountMap, monday.getTime()]);

  const activeDaysCount = useMemo(() => {
    return heatGrid.flat().filter((c) => c.count > 0).length;
  }, [heatGrid]);

  const [selectedCell, setSelectedCell] = useState<{ dateStr: string; count: number } | null>(null);

  const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  const dayLabelWidth = s(28);
  const heatCellSize = Math.floor((width - outerPad - dayLabelWidth - s(Spacing.sm) * (WEEKS - 1)) / WEEKS);

  function heatColor(count: number): string {
    if (count === 0) return HEATMAP_COLORS[0];
    if (count === 1) return HEATMAP_COLORS[1];
    if (count === 2) return HEATMAP_COLORS[2];
    if (count === 3) return HEATMAP_COLORS[3];
    return HEATMAP_COLORS[4];
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: scrollPadBottom, paddingHorizontal: s(Spacing.md + 4) }}
    >
      {/* ── Level / XP Card ────────────────────────────────── */}
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={[styles.cardLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>CURRENT STATUS</Text>
        <View style={styles.levelRow}>
          <Text style={{ fontSize: s(FontSize.xl + 2), fontWeight: '800', color: colors.text }}>
            Level {level}{' '}
            <Text style={{ color: colors.primary }}>{title}</Text>
          </Text>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.xpVal, { color: colors.primary, fontSize: s(FontSize.xl) }]}>
              {totalXP.toLocaleString()}
            </Text>
            <Text style={[styles.xpLabel, { color: colors.primary, fontSize: s(FontSize.xs) }]}>XP</Text>
          </View>
        </View>
        <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
          <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${Math.round(levelPct * 100)}%` as `${number}%` }]} />
        </View>
        <View style={styles.xpFooter}>
          <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs) }]}>Next Level: {(level * 300).toLocaleString()} XP</Text>
          <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs) }]}>{Math.round(levelPct * 100)}% Completed</Text>
        </View>
      </View>

      {/* ── Streak Card ────────────────────────────────────── */}
      <View style={[styles.streakCard, { backgroundColor: colors.primary }]}>
        <View style={styles.streakLeft}>
          <Text style={[styles.streakLabel, { fontSize: s(FontSize.xs) }]}>CURRENT STREAK</Text>
          <Text style={[styles.streakDays, { fontSize: s(FontSize.xxxl + 4) }]}>
            {currentStreak}{' '}
            <Text style={{ fontSize: s(FontSize.xxl) }}>Days</Text>
          </Text>
          <Text style={[styles.streakBest, { fontSize: s(FontSize.sm) }]}>
            Personal best: {bestStreak} day{bestStreak !== 1 ? 's' : ''}
          </Text>
        </View>
        <Ionicons name="flash" size={s(80)} color="rgba(255,255,255,0.12)" style={styles.streakIcon} />
      </View>

      {/* ── Focus Performance ──────────────────────────────── */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
          Focus{'\n'}Performance
        </Text>
        <View style={[styles.toggle, { backgroundColor: colors.border }]}>
          {(['weekly', 'monthly'] as const).map((v) => (
            <TouchableOpacity
              key={v}
              style={[styles.toggleBtn, perfView === v && { backgroundColor: colors.surface }]}
              onPress={() => setPerfView(v)}
            >
              <Text style={[styles.toggleText, {
                color: perfView === v ? colors.primary : colors.textMuted,
                fontSize: s(FontSize.sm - 1),
              }]}>
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        {/* SVG Line Chart */}
        <Svg width={chartW} height={chartH + s(4)} style={{ overflow: 'visible' }}>
          <Defs>
            <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={0.18} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {/* Area fill */}
          <Path d={areaPath} fill="url(#areaGrad)" />
          {/* Line */}
          <Path d={linePath} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>

        {/* X-axis labels */}
        <View style={styles.chartXLabels}>
          {chartLabels.map((label, i) => (
            <Text
              key={i}
              style={[styles.chartLabel, {
                color: i === highlightIdx ? colors.primary : colors.textMuted,
                fontSize: s(FontSize.xs),
                fontWeight: i === highlightIdx ? '700' : '400',
              }]}
            >
              {label}
            </Text>
          ))}
        </View>

        <View style={[styles.chartDivider, { backgroundColor: colors.border }]} />

        {/* Footer stats */}
        <View style={styles.chartFooter}>
          <View>
            <Text style={[styles.chartStatLabel, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
              AVG DAILY FOCUS
            </Text>
            <Text style={[styles.chartStatVal, { color: colors.text, fontSize: s(FontSize.md) }]}>
              {avgDailyFocus}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.chartStatLabel, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
              PEAK EFFICIENCY
            </Text>
            <Text style={[styles.chartStatVal, { color: colors.text, fontSize: s(FontSize.md) }]}>
              {peakEfficiency}
            </Text>
          </View>
        </View>
      </View>

      {/* ── Daily Activity Grid ─────────────────────────────── */}
      <View style={[styles.sectionHeader, { marginTop: s(Spacing.sm) }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl), lineHeight: undefined }]}>
            Daily Activity Grid
          </Text>
          <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs), marginTop: 2 }]}>
            Visual breakdown of your completed routines over the last 12 weeks
          </Text>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        {/* Summary header */}
        <View style={styles.heatSummaryRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(Spacing.xs) }}>
            <Ionicons name="calendar-outline" size={s(16)} color={colors.primary} />
            <Text style={{ color: colors.text, fontSize: s(FontSize.sm), fontWeight: '700' }}>
              {activeDaysCount} Active Days
            </Text>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: s(FontSize.xs) }}>
            Last 12 Weeks
          </Text>
        </View>

        <View style={[styles.chartDivider, { backgroundColor: colors.border, marginVertical: s(Spacing.sm) }]} />

        {/* Heatmap grid: 7 rows × 12 cols with Day Labels */}
        <View style={{ flexDirection: 'row' }}>
          {/* Day of Week Labels */}
          <View style={{ width: dayLabelWidth, justifyContent: 'space-between', paddingVertical: 1 }}>
            {DAY_LABELS.map((lbl, idx) => (
              <Text key={idx} style={{ color: colors.textMuted, fontSize: s(10), fontWeight: '600', height: heatCellSize, lineHeight: heatCellSize }}>
                {lbl}
              </Text>
            ))}
          </View>

          {/* Grid Columns */}
          <View style={{ flex: 1 }}>
            {Array.from({ length: 7 }, (_, day) => (
              <View key={day} style={[styles.heatRow, { marginBottom: day < 6 ? 3 : 0 }]}>
                {heatGrid.map((week, wi) => {
                  const cell = week[day];
                  const isSelected = selectedCell?.dateStr === cell.dateStr;
                  return (
                    <TouchableOpacity
                      key={wi}
                      onPress={() => setSelectedCell(cell)}
                      activeOpacity={0.7}
                      style={{
                        width: heatCellSize, height: heatCellSize,
                        borderRadius: 3,
                        backgroundColor: heatColor(cell.count),
                        marginRight: wi < WEEKS - 1 ? 3 : 0,
                        borderWidth: isSelected ? 1.5 : 0,
                        borderColor: isSelected ? colors.primary : 'transparent',
                      }}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Interactive Tooltip */}
        <View style={[styles.heatTooltip, { backgroundColor: colors.surfaceAlt, marginTop: s(Spacing.md) }]}>
          <Ionicons name="information-circle-outline" size={s(16)} color={colors.primary} />
          <Text style={{ color: colors.textSecondary, fontSize: s(FontSize.xs), flex: 1, fontWeight: '500' }}>
            {selectedCell
              ? `${fmtShort(selectedCell.dateStr)}: ${selectedCell.count} habit${selectedCell.count !== 1 ? 's' : ''} completed`
              : 'Tap any square to view habits completed on that date.'}
          </Text>
        </View>

        {/* Legend */}
        <View style={[styles.legendRow, { marginTop: s(Spacing.sm) }]}>
          <Text style={[styles.legendLabel, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
            0 habits
          </Text>
          {HEATMAP_COLORS.map((c, i) => (
            <View key={i} style={{ width: s(12), height: s(12), borderRadius: 2, backgroundColor: c, marginHorizontal: 2 }} />
          ))}
          <Text style={[styles.legendLabel, { color: colors.textMuted, fontSize: s(FontSize.xs - 1), marginLeft: 4 }]}>
            4+ / day
          </Text>
        </View>
      </View>

      {/* ── Milestones ─────────────────────────────────────── */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl), lineHeight: undefined }]}>
          Milestones
        </Text>
        <TouchableOpacity onPress={() => setShowAllMilestones((v) => !v)} activeOpacity={0.7}>
          <Text style={[{ color: colors.primary, fontSize: s(FontSize.sm), fontWeight: '700' }]}>
            {showAllMilestones ? 'Show Less' : 'View All'}
          </Text>
        </TouchableOpacity>
      </View>

      {showAllMilestones ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(Spacing.sm), marginBottom: s(Spacing.lg) }}>
          {MILESTONES.map((m) => {
            const unlocked = m.check(mStats);
            return (
              <View
                key={m.name}
                style={[styles.milestoneCard, { backgroundColor: colors.surface, width: '31%' }]}
              >
                <View style={[
                  styles.milestoneIcon,
                  {
                    backgroundColor: unlocked ? m.bg : colors.border,
                    width: s(52), height: s(52), borderRadius: s(26),
                  },
                ]}>
                  <Ionicons name={m.icon} size={s(24)} color={unlocked ? m.color : colors.textMuted} />
                  {!unlocked && (
                    <View style={styles.lockOverlay}>
                      <Ionicons name="lock-closed" size={s(10)} color={colors.textMuted} />
                    </View>
                  )}
                </View>
                <Text style={[styles.milestoneName, { color: unlocked ? colors.text : colors.textMuted, fontSize: s(FontSize.xs) }]} numberOfLines={2}>
                  {m.name}
                </Text>
                <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs - 1), textAlign: 'center' }]}>
                  {m.desc}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: s(Spacing.lg) }}>
          {MILESTONES.map((m) => {
            const unlocked = m.check(mStats);
            return (
              <View
                key={m.name}
                style={[styles.milestoneCard, { backgroundColor: colors.surface, marginRight: s(Spacing.sm) }]}
              >
                <View style={[
                  styles.milestoneIcon,
                  {
                    backgroundColor: unlocked ? m.bg : colors.border,
                    width: s(52), height: s(52), borderRadius: s(26),
                  },
                ]}>
                  <Ionicons name={m.icon} size={s(24)} color={unlocked ? m.color : colors.textMuted} />
                  {!unlocked && (
                    <View style={styles.lockOverlay}>
                      <Ionicons name="lock-closed" size={s(10)} color={colors.textMuted} />
                    </View>
                  )}
                </View>
                <Text style={[styles.milestoneName, { color: unlocked ? colors.text : colors.textMuted, fontSize: s(FontSize.xs) }]} numberOfLines={2}>
                  {m.name}
                </Text>
                <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs - 1), textAlign: 'center' }]}>
                  {m.desc}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* ── Streak History ─────────────────────────────────── */}
      {streakHistory.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl), marginBottom: s(Spacing.sm) }]}>
            Streak History
          </Text>

          {streakHistory.map((rec, i) => (
            <View key={i} style={[styles.streakHistRow, { backgroundColor: colors.surface }]}>
              <View style={[styles.streakHistIcon, { backgroundColor: rec.ongoing ? colors.primaryLight : colors.surfaceAlt }]}>
                <Ionicons
                  name={rec.ongoing ? 'sync-circle-outline' : 'checkmark-circle-outline'}
                  size={s(22)}
                  color={rec.ongoing ? colors.primary : colors.textMuted}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.streakHistTitle, { color: colors.text, fontSize: s(FontSize.base) }]}>
                  {rec.days} Day Streak
                </Text>
                <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
                  {rec.ongoing ? `Ongoing — Started ${fmtShort(rec.start)}` : `${fmtShort(rec.start)} — ${fmtShort(rec.end)}`}
                </Text>
              </View>
              <Text style={[styles.streakXP, { color: '#22C55E', fontSize: s(FontSize.md) }]}>
                +{rec.days * 25} XP
              </Text>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl, padding: Spacing.md, marginBottom: Spacing.md,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 3,
  },
  cardLabel: { fontWeight: '700', letterSpacing: 1.2, marginBottom: Spacing.xs },
  levelRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: Spacing.sm },
  xpVal: { fontWeight: '800', lineHeight: 28 },
  xpLabel: { fontWeight: '700', letterSpacing: 1 },
  barTrack: { height: 7, borderRadius: 99, overflow: 'hidden', marginBottom: Spacing.xs },
  barFill:  { height: '100%', borderRadius: 99 },
  xpFooter: { flexDirection: 'row', justifyContent: 'space-between' },

  streakCard: {
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.lg,
    flexDirection: 'row', alignItems: 'center', overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 8,
  },
  streakLeft: { flex: 1 },
  streakLabel: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', letterSpacing: 1.2, marginBottom: 4 },
  streakDays: { color: '#fff', fontWeight: '900', letterSpacing: -1 },
  streakBest: { color: 'rgba(255,255,255,0.75)', fontWeight: '400', marginTop: 4 },
  streakIcon: { position: 'absolute', right: -8, bottom: -12 },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3, lineHeight: 28 },

  toggle: { flexDirection: 'row', borderRadius: Radius.full, padding: 3 },
  toggleBtn: { paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs, borderRadius: Radius.full },
  toggleText: { fontWeight: '700' },

  chartXLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm },
  chartLabel: { flex: 1, textAlign: 'center' },
  chartDivider: { height: 1, marginVertical: Spacing.sm },
  chartFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  chartStatLabel: { fontWeight: '700', letterSpacing: 0.8, marginBottom: 2 },
  chartStatVal: { fontWeight: '700' },

  heatRow: { flexDirection: 'row' },
  heatSummaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heatTooltip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm + 2,
    borderRadius: Radius.md,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.sm },
  legendLabel: { fontWeight: '500' },

  milestoneCard: {
    width: 90, borderRadius: Radius.lg, padding: Spacing.sm, alignItems: 'center', gap: 4,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  milestoneIcon: { alignItems: 'center', justifyContent: 'center' },
  lockOverlay: { position: 'absolute', bottom: 0, right: 0, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 8, padding: 2 },
  milestoneName: { fontWeight: '700', textAlign: 'center', letterSpacing: -0.1 },

  streakHistRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderRadius: Radius.xl, padding: Spacing.md, marginBottom: Spacing.sm,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  streakHistIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  streakHistTitle: { fontWeight: '700', marginBottom: 2 },
  streakXP: { fontWeight: '800' },
});

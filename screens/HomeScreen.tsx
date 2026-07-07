import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AddRoutineInput from '../components/AddRoutineInput';
import AddCheckInModal from '../components/AddCheckInModal';
import BottomNav from '../components/BottomNav';
import TimelineItem from '../components/TimelineItem';
import HabitsScreen from './HabitsScreen';
import CalendarScreen from './CalendarScreen';
import StatsScreen from './StatsScreen';
import ProfileScreen from './ProfileScreen';
import SettingsScreen from './SettingsScreen';
import ResetPasswordScreen from './ResetPasswordScreen';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { type CheckIn } from '../types/checkin';
import { cancelRoutineNotifications, rescheduleAllRoutines, scheduleRoutineNotifications } from '../utils/notifications';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const AVATAR = require('../assets/icon.png') as number;
const PERIOD_ORDER: RoutinePeriod[] = ['morning', 'afternoon', 'evening', 'night'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTime(timeStr: string): RoutineTime {
  const [h, m] = timeStr.split(':').map(Number);
  return { hour: h, minute: m };
}

function fmtTime(t: RoutineTime): string {
  return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}:00`;
}

// 0=Mon…6=Sun to match DAY_LABELS order; undefined/empty = every day
function isScheduledToday(recurrenceDays?: number[]): boolean {
  if (!recurrenceDays || recurrenceDays.length === 0) return true;
  const jsDow  = new Date().getDay();          // 0=Sun, 1=Mon…
  const ourDow = (jsDow + 6) % 7;             // 0=Mon…6=Sun
  return recurrenceDays.includes(ourDow);
}

interface HomeProps { userId: string; onLogout: () => void }

export default function HomeScreen({ userId, onLogout }: HomeProps) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines]           = useState<Routine[]>([]);
  const [checkIns, setCheckIns]           = useState<CheckIn[]>([]);
  const [loading, setLoading]             = useState(true);
  const [profile, setProfile]             = useState<{ displayName: string; avatarUrl: string | null }>({ displayName: '', avatarUrl: null });
  const [showAddModal, setShowAddModal]         = useState(false);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [editingRoutine, setEditingRoutine]     = useState<Routine | null>(null);
  const [editingCheckIn, setEditingCheckIn]     = useState<CheckIn | null>(null);
  const [activeTab, setActiveTab]               = useState(0);
  const [showSettings, setShowSettings]         = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [openMenuId, setOpenMenuId]             = useState<string | null>(null);
  const fabScale = useRef(new Animated.Value(1)).current;

  // Refs so callbacks always see the latest data without being recreated
  const routinesRef = useRef<Routine[]>([]);
  routinesRef.current = routines;
  const checkInsRef = useRef<CheckIn[]>([]);
  checkInsRef.current = checkIns;

  // ─── initial load ────────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      // Active routines
      const { data: rows } = await supabase
        .from('routines')
        .select('id, name, period_id, start_time, recurrence_days, sort_order, created_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('sort_order');

      if (!rows) { setLoading(false); return; }

      // Last 90 days of completions
      const since = new Date();
      since.setDate(since.getDate() - 90);
      const { data: comps } = await supabase
        .from('routine_completions')
        .select('routine_id, completed_date')
        .eq('user_id', userId)
        .gte('completed_date', toDateStr(since));

      const today = toDateStr(new Date());

      const loadedRoutines = rows.map((r) => ({
        id: r.id,
        text: r.name,
        completed: (comps ?? []).some((c) => c.routine_id === r.id && c.completed_date === today),
        createdAt: new Date(r.created_at),
        period: r.period_id as RoutinePeriod | undefined,
        startTime: r.start_time ? parseTime(r.start_time) : undefined,
        recurrenceDays: (r.recurrence_days as number[] | null) ?? undefined,
        completionHistory: (comps ?? [])
          .filter((c) => c.routine_id === r.id)
          .map((c) => c.completed_date as string),
      }));
      setRoutines(loadedRoutines);
      // Reschedule here using the local array — calling this in .then() would
      // use a stale ref since React state hasn't committed yet at that point.
      rescheduleAllRoutines(loadedRoutines);

      // ── Load check-ins with 30-day log history ───────────────
      const { data: ciRows } = await supabase
        .from('check_ins')
        .select('id, name, description, icon, color, bg_color, target_count, xp_per_log, recurrence_days, sort_order, created_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('sort_order');

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const { data: allCiLogs } = await supabase
        .from('check_in_logs')
        .select('check_in_id, logged_date')
        .eq('user_id', userId)
        .gte('logged_date', toDateStr(thirtyDaysAgo));

      // Group logs: key = "ciId::date" → count
      const logCounts = new Map<string, number>();
      (allCiLogs ?? []).forEach((l) => {
        const key = `${l.check_in_id as string}::${l.logged_date as string}`;
        logCounts.set(key, (logCounts.get(key) ?? 0) + 1);
      });

      setCheckIns((ciRows ?? []).map((ci) => {
        const todayCount = logCounts.get(`${ci.id as string}::${today}`) ?? 0;
        const target     = ci.target_count as number;
        const completionHistory: string[] = [];
        logCounts.forEach((count, key) => {
          if (key.startsWith(`${ci.id as string}::`) && count >= target) {
            completionHistory.push(key.split('::')[1]);
          }
        });
        return {
          id:          ci.id as string,
          name:        ci.name as string,
          description: ci.description as string,
          icon:        ci.icon as string,
          color:       ci.color as string,
          bgColor:     ci.bg_color as string,
          targetCount: target,
          xpPerLog:       ci.xp_per_log as number,
          recurrenceDays: (ci.recurrence_days as number[] | null) ?? undefined,
          todayCount,
          completionHistory,
          createdAt:      new Date(ci.created_at as string),
        };
      }));

      // Profile
      const { data: prof } = await supabase
        .from('profiles')
        .select('display_name, avatar_url')
        .eq('id', userId)
        .single();
      if (prof) setProfile({ displayName: (prof.display_name as string) || '', avatarUrl: (prof.avatar_url as string | null) ?? null });

      setLoading(false);
    }
    load();
  }, [userId]);

  // ─── data helpers ────────────────────────────────────────────────────────────

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime, recurrenceDays?: number[]) => {
      const { data, error } = await supabase
        .from('routines')
        .insert({
          user_id:         userId,
          name:            text,
          period_id:       period ?? null,
          start_time:      startTime ? fmtTime(startTime) : null,
          recurrence_days: recurrenceDays ?? null,
          sort_order:      routinesRef.current.length,
        })
        .select('id, created_at')
        .single();

      if (error || !data) return;

      const r: Routine = {
        id: data.id as string,
        text,
        completed: false,
        createdAt: new Date(data.created_at as string),
        period,
        startTime,
        recurrenceDays,
        completionHistory: [],
      };
      const { startNotifIds } = await scheduleRoutineNotifications(r);
      r.startNotifIds = startNotifIds;
      setRoutines((prev) => [r, ...prev]);
    },
    [userId],
  );

  const toggleRoutine = useCallback(async (id: string) => {
    const today = toDateStr(new Date());
    const routine = routinesRef.current.find((r) => r.id === id);
    if (!routine) return;
    const wasCompleted = routine.completed;

    // Optimistic update
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const history = r.completionHistory ?? [];
        const newHistory = wasCompleted
          ? history.filter((d) => d !== today)
          : [...history.filter((d) => d !== today), today];
        return { ...r, completed: !wasCompleted, completionHistory: newHistory };
      }),
    );

    // Sync to DB
    if (wasCompleted) {
      await supabase.from('routine_completions')
        .delete()
        .eq('routine_id', id)
        .eq('completed_date', today);
    } else {
      await supabase.from('routine_completions').insert({
        routine_id: id, user_id: userId, completed_date: today,
      });
    }
  }, [userId]);

  const deleteRoutine = useCallback(async (id: string) => {
    setRoutines((prev) => {
      const t = prev.find((r) => r.id === id);
      if (t) cancelRoutineNotifications(t);
      return prev.filter((r) => r.id !== id);
    });
    await supabase.from('routines').update({ is_active: false }).eq('id', id);
  }, []);

  const editRoutine = useCallback((id: string) => {
    const r = routinesRef.current.find((x) => x.id === id);
    if (r) setEditingRoutine(r);
  }, []);

  const updateRoutine = useCallback(async (
    id: string, text: string, period: RoutinePeriod, startTime: RoutineTime, recurrenceDays?: number[],
  ) => {
    // Cancel existing notifications before re-scheduling with new settings
    const existing = routinesRef.current.find((r) => r.id === id);
    if (existing) await cancelRoutineNotifications(existing);

    const { startNotifIds } = await scheduleRoutineNotifications(
      { id, text, completed: false, createdAt: new Date(), period, startTime, recurrenceDays },
    );

    setRoutines((prev) =>
      prev.map((r) => r.id === id ? { ...r, text, period, startTime, recurrenceDays, startNotifIds } : r),
    );
    setEditingRoutine(null);
    await supabase.from('routines').update({
      name: text, period_id: period, start_time: fmtTime(startTime),
      recurrence_days: recurrenceDays ?? null,
    }).eq('id', id);
  }, []);

  // ─── check-in helpers ────────────────────────────────────────────────────────

  const logCheckIn = useCallback(async (id: string) => {
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (!ci || ci.todayCount >= ci.targetCount) return;

    const today     = toDateStr(new Date());
    const newCount  = ci.todayCount + 1;
    const hitTarget = newCount >= ci.targetCount;

    // Optimistic — also update completionHistory when target is hit
    setCheckIns((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const history = hitTarget && !c.completionHistory.includes(today)
          ? [...c.completionHistory, today]
          : c.completionHistory;
        return { ...c, todayCount: newCount, completionHistory: history };
      }),
    );

    await supabase.from('check_in_logs').insert({
      check_in_id: id, user_id: userId, logged_date: today,
    });
  }, [userId]);

  const addCheckIn = useCallback(async (
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number, recurrenceDays?: number[],
  ) => {
    const { data, error } = await supabase
      .from('check_ins')
      .insert({
        user_id: userId, name, description, icon,
        color, bg_color: bgColor, target_count: targetCount,
        recurrence_days: recurrenceDays ?? null,
        sort_order: checkInsRef.current.length,
      })
      .select('id, created_at')
      .single();

    if (error || !data) return;

    setCheckIns((prev) => [...prev, {
      id: data.id as string, name, description, icon, color, bgColor,
      targetCount, xpPerLog: 25, todayCount: 0,
      recurrenceDays,
      completionHistory: [],
      createdAt: new Date(data.created_at as string),
    }]);
  }, [userId]);

  const deleteCheckIn = useCallback(async (id: string) => {
    setCheckIns((prev) => prev.filter((c) => c.id !== id));
    await supabase.from('check_ins').update({ is_active: false }).eq('id', id);
  }, []);

  const editCheckIn = useCallback((id: string) => {
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (ci) setEditingCheckIn(ci);
  }, []);

  const updateCheckIn = useCallback(async (
    id: string,
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number, recurrenceDays?: number[],
  ) => {
    setCheckIns((prev) =>
      prev.map((c) => c.id === id ? { ...c, name, description, icon, color, bgColor, targetCount, recurrenceDays } : c),
    );
    setEditingCheckIn(null);
    await supabase.from('check_ins').update({
      name, description, icon, color, bg_color: bgColor, target_count: targetCount,
      recurrence_days: recurrenceDays ?? null,
    }).eq('id', id);
  }, []);

  const updateProfile = useCallback(async (displayName: string, avatarUrl?: string) => {
    const patch: Record<string, string> = { display_name: displayName, updated_at: new Date().toISOString() };
    if (avatarUrl !== undefined) patch.avatar_url = avatarUrl;
    await supabase.from('profiles').update(patch).eq('id', userId);
    setProfile((prev) => ({ ...prev, displayName, ...(avatarUrl !== undefined ? { avatarUrl } : {}) }));
  }, [userId]);

  // ─── loading screen ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // ─── derived stats (today's scheduled routines only) ────────────────────────

  const todayRoutines  = routines.filter((r) => isScheduledToday(r.recurrenceDays));
  const todayCheckIns  = checkIns.filter((ci) => isScheduledToday(ci.recurrenceDays));
  const completedCount = todayRoutines.filter((r) => r.completed).length;
  const totalCount     = todayRoutines.length;
  const pct            = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const remaining      = totalCount - completedCount;

  // ─── grouping ────────────────────────────────────────────────────────────────

  const sections = PERIOD_ORDER.map((p) => ({
    period: p,
    config: PERIODS.find((c) => c.key === p)!,
    items: todayRoutines
      .filter((r) => r.period === p)
      .sort((a, b) => {
        if (!a.startTime) return 1;
        if (!b.startTime) return -1;
        return (a.startTime.hour * 60 + a.startTime.minute) - (b.startTime.hour * 60 + b.startTime.minute);
      }),
  })).filter((s) => s.items.length > 0);

  const ungrouped = todayRoutines.filter((r) => !r.period);

  // ─── FAB ────────────────────────────────────────────────────────────────────

  function onFabPress() {
    Animated.sequence([
      Animated.timing(fabScale, { toValue: 0.85, duration: 80, useNativeDriver: true }),
      Animated.spring(fabScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();
    setShowAddModal(true);
  }

  const statusBarH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;
  const BOTTOM_NAV_H = 60 + Math.max(insets.bottom, 8);

  const headerBlock = (
    <>
      <View style={{ height: statusBarH + insets.top }} />
      <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
        <View style={styles.headerLeft}>
          <Image
            source={AVATAR}
            style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
          />
          <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
            Go Routine
          </Text>
        </View>
        <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
          <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>

      {/* ── Tab 0: Daily Timeline ────────────────────────── */}
      {activeTab === 0 && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: BOTTOM_NAV_H + 80 }}
        >
          {headerBlock}

          <View style={{ paddingHorizontal: s(Spacing.md + 4) }}>
            {/* Progress Card */}
            <View style={[styles.progressCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.progressLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                TODAY'S ROUTINE
              </Text>
              <Text style={[styles.progressPct, { color: colors.text, fontSize: s(FontSize.xxxl) }]}>
                {pct}% Complete
              </Text>
              <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
                <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${pct}%` as `${number}%` }]} />
              </View>
              <Text style={[styles.progressSub, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                {totalCount === 0
                  ? 'Add your first routine below.'
                  : remaining === 0
                  ? 'All done! Great work today 🎉'
                  : `${remaining} habit${remaining !== 1 ? 's' : ''} remaining for peak focus.`}
              </Text>
            </View>

            {/* Today's Habits quick-access */}
            {todayCheckIns.length > 0 && (
              <View style={{ marginTop: s(Spacing.lg) }}>
                <View style={[styles.sectionHeader, { justifyContent: 'space-between' }]}>
                  <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                    Today's Habits
                  </Text>
                  <TouchableOpacity onPress={() => setActiveTab(1)}>
                    <Text style={{ color: colors.primary, fontSize: s(FontSize.sm), fontWeight: '700' }}>
                      VIEW ALL
                    </Text>
                  </TouchableOpacity>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginTop: s(Spacing.sm) }}
                  contentContainerStyle={{ gap: s(Spacing.sm), paddingRight: s(Spacing.md) }}
                >
                  {todayCheckIns.map((ci) => {
                    const done = ci.todayCount >= ci.targetCount;
                    return (
                      <View key={ci.id} style={[styles.habitCard, { backgroundColor: colors.surface, width: s(140) }]}>
                        <View style={styles.habitCardTop}>
                          <View style={[styles.habitCardIcon, { backgroundColor: ci.bgColor, width: s(40), height: s(40), borderRadius: s(20) }]}>
                            <Ionicons name={ci.icon as keyof typeof Ionicons.glyphMap} size={s(20)} color={ci.color} />
                          </View>
                          <View style={[styles.xpBadge, { backgroundColor: ci.bgColor }]}>
                            <Ionicons name="flash" size={s(10)} color={ci.color} />
                            <Text style={[styles.xpText, { color: ci.color, fontSize: s(FontSize.xs - 1) }]}>
                              {ci.xpPerLog}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.habitCardName, { color: colors.text, fontSize: s(FontSize.sm) }]} numberOfLines={1}>
                          {ci.name}
                        </Text>
                        <Text style={[styles.habitCardProgress, { color: colors.textMuted, fontSize: s(FontSize.xs) }]} numberOfLines={1}>
                          {ci.todayCount}/{ci.targetCount}{ci.description ? ` ${ci.description}` : ''}
                        </Text>
                        {done ? (
                          <View style={styles.doneBtn}>
                            <Ionicons name="checkmark" size={s(12)} color="#22C55E" />
                            <Text style={[styles.doneBtnText, { fontSize: s(FontSize.xs) }]}>DONE</Text>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={[styles.checkInBtn, { backgroundColor: ci.color + '18', borderColor: ci.color + '50' }]}
                            onPress={() => logCheckIn(ci.id)}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.checkInBtnText, { color: ci.color, fontSize: s(FontSize.xs) }]}>
                              CHECK IN
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Period sections */}
            {sections.map((section) => (
              <View key={section.period} style={{ marginTop: s(Spacing.lg) }}>
                <View style={styles.sectionHeader}>
                  <Ionicons
                    name={section.config.icon as keyof typeof Ionicons.glyphMap}
                    size={s(20)}
                    color={section.config.color}
                  />
                  <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                    {section.config.label}
                  </Text>
                </View>
                <View style={{ marginTop: s(Spacing.sm) }}>
                  {section.items.map((routine, i) => (
                    <TimelineItem
                      key={routine.id}
                      routine={routine}
                      isFirst={i === 0}
                      isLast={i === section.items.length - 1}
                      onToggle={toggleRoutine}
                      onEdit={editRoutine}
                      onDelete={deleteRoutine}
                      menuOpen={openMenuId === routine.id}
                      onMenuOpen={() => setOpenMenuId(routine.id)}
                      onMenuClose={() => setOpenMenuId(null)}
                    />
                  ))}
                </View>
              </View>
            ))}

            {/* Ungrouped */}
            {ungrouped.length > 0 && (
              <View style={{ marginTop: s(Spacing.lg) }}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="list-outline" size={s(20)} color={colors.textMuted} />
                  <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                    General
                  </Text>
                </View>
                <View style={{ marginTop: s(Spacing.sm) }}>
                  {ungrouped.map((routine, idx) => (
                    <TimelineItem
                      key={routine.id}
                      routine={routine}
                      isFirst={idx === 0}
                      isLast={idx === ungrouped.length - 1}
                      onToggle={toggleRoutine}
                      onEdit={editRoutine}
                      onDelete={deleteRoutine}
                      menuOpen={openMenuId === routine.id}
                      onMenuOpen={() => setOpenMenuId(routine.id)}
                      onMenuClose={() => setOpenMenuId(null)}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Empty state */}
            {routines.length === 0 && (
              <View style={styles.empty}>
                <Ionicons name="clipboard-outline" size={s(52)} color={colors.border} />
                <Text style={[styles.emptyTitle, { color: colors.text, fontSize: s(FontSize.md) }]}>
                  No routines yet
                </Text>
                <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                  Tap + to add your first daily habit.
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* ── Tab 1: Habits Tracker ────────────────────────── */}
      {activeTab === 1 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image
                source={AVATAR}
                style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
              />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
                Go Routine
              </Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]} onPress={() => setShowSettings(true)}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <HabitsScreen
            checkIns={checkIns}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onLogCheckIn={logCheckIn}
            onEditCheckIn={editCheckIn}
            onDeleteCheckIn={deleteCheckIn}
            onAddPress={() => setShowCheckInModal(true)}
          />
        </>
      )}

      {/* ── Tab 2: Calendar ─────────────────────────────── */}
      {activeTab === 2 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image
                source={AVATAR}
                style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
              />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
                Go Routine
              </Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]} onPress={() => setShowSettings(true)}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <CalendarScreen
            routines={routines}
            checkIns={checkIns}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onEditRoutine={editRoutine}
            onDeleteRoutine={deleteRoutine}
            onEditCheckIn={editCheckIn}
            onDeleteCheckIn={deleteCheckIn}
          />
        </>
      )}

      {/* ── Tab 3: Stats ────────────────────────────────── */}
      {activeTab === 3 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]} onPress={() => setShowSettings(true)}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <StatsScreen routines={routines} scrollPadBottom={BOTTOM_NAV_H + 80} />
        </>
      )}

      {/* ── Tab 4: Profile ──────────────────────────────── */}
      {activeTab === 4 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]} onPress={() => setShowSettings(true)}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <ProfileScreen
            userId={userId}
            routines={routines}
            displayName={profile.displayName}
            avatarUrl={profile.avatarUrl}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onLogout={onLogout}
            onOpenSettings={() => setShowSettings(true)}
            onUpdateProfile={updateProfile}
          />
        </>
      )}

      {/* ── FAB (tab 0 only) ─────────────────────────────── */}
      {activeTab === 0 && (
        <Animated.View
          style={[styles.fabWrap, { bottom: BOTTOM_NAV_H + 16, transform: [{ scale: fabScale }] }]}
        >
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
            onPress={onFabPress}
            activeOpacity={1}
          >
            <Ionicons name="add" size={s(30)} color="#fff" />
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── Bottom Nav ───────────────────────────────────── */}
      <View style={styles.navWrap}>
        <BottomNav activeIndex={activeTab} onTabPress={setActiveTab} />
      </View>

      <AddRoutineInput
        visible={showAddModal || editingRoutine !== null}
        editId={editingRoutine?.id}
        initialValues={editingRoutine ? { text: editingRoutine.text, startTime: editingRoutine.startTime, recurrenceDays: editingRoutine.recurrenceDays } : undefined}
        onClose={() => { setShowAddModal(false); setEditingRoutine(null); }}
        onAdd={addRoutine}
        onSave={updateRoutine}
      />

      {/* ── Settings overlay ─────────────────────────── */}
      {showSettings && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.background }]}>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <TouchableOpacity
              style={[styles.gearBtn, { backgroundColor: colors.surface }]}
              onPress={() => setShowSettings(false)}
            >
              <Ionicons name="arrow-back" size={s(20)} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.appName, { color: colors.text, fontSize: s(FontSize.md) }]}>Settings</Text>
            <View style={{ width: s(36) }} />
          </View>
          <SettingsScreen
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onChangePassword={() => { setShowSettings(false); setShowChangePassword(true); }}
          />
        </View>
      )}

      {/* ── Change password overlay ──────────────────── */}
      {showChangePassword && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.background }]}>
          <ResetPasswordScreen
            title="Change Password"
            onSuccess={() => setShowChangePassword(false)}
            onBack={() => setShowChangePassword(false)}
          />
        </View>
      )}

      <AddCheckInModal
        visible={showCheckInModal || editingCheckIn !== null}
        editId={editingCheckIn?.id}
        initialValues={editingCheckIn ? {
          name:          editingCheckIn.name,
          description:   editingCheckIn.description,
          icon:          editingCheckIn.icon,
          color:         editingCheckIn.color,
          bgColor:       editingCheckIn.bgColor,
          targetCount:   editingCheckIn.targetCount,
          recurrenceDays: editingCheckIn.recurrenceDays,
        } : undefined}
        onClose={() => { setShowCheckInModal(false); setEditingCheckIn(null); }}
        onAdd={addCheckIn}
        onSave={updateCheckIn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  settingsOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  appName: { fontWeight: '800', letterSpacing: -0.3 },
  gearBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2,
  },

  progressCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  progressLabel: {
    fontWeight: '700', letterSpacing: 1.4,
    textTransform: 'uppercase', textAlign: 'center', marginBottom: Spacing.xs,
  },
  progressPct: { fontWeight: '800', letterSpacing: -1, textAlign: 'center', marginBottom: Spacing.md },
  barTrack: { width: '100%', height: 8, borderRadius: Radius.full, overflow: 'hidden', marginBottom: Spacing.sm },
  barFill: { height: '100%', borderRadius: Radius.full },
  progressSub: { textAlign: 'center', fontWeight: '400' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3 },

  empty: { alignItems: 'center', paddingTop: Spacing.xxl, paddingBottom: Spacing.xl, gap: Spacing.sm },
  emptyTitle: { fontWeight: '700' },
  emptyText: { fontWeight: '400', textAlign: 'center' },

  habitCard: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    gap: Spacing.xs,
  },
  habitCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xs,
  },
  habitCardIcon: { alignItems: 'center', justifyContent: 'center' },
  xpBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    borderRadius: 99, paddingHorizontal: 6, paddingVertical: 3,
  },
  xpText: { fontWeight: '700' },
  habitCardName: { fontWeight: '700', letterSpacing: -0.2 },
  habitCardProgress: { fontWeight: '400' },
  checkInBtn: {
    borderWidth: 1.5, borderRadius: 99,
    paddingVertical: 5, alignItems: 'center', marginTop: Spacing.xs,
  },
  checkInBtnText: { fontWeight: '800', letterSpacing: 0.4 },
  doneBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 3, borderRadius: 99, paddingVertical: 5, marginTop: Spacing.xs,
    backgroundColor: '#DCFCE7',
  },
  doneBtnText: { fontWeight: '800', color: '#22C55E', letterSpacing: 0.4 },

  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },

  navWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },

});

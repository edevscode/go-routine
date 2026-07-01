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
import CheckInCard from '../components/CheckInCard';
import TimelineItem from '../components/TimelineItem';
import HabitsScreen from './HabitsScreen';
import CalendarScreen from './CalendarScreen';
import StatsScreen from './StatsScreen';
import ProfileScreen from './ProfileScreen';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { type CheckIn } from '../types/checkin';
import { cancelRoutineNotifications, scheduleRoutineNotifications } from '../utils/notifications';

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

interface HomeProps { userId: string; onLogout: () => void }

export default function HomeScreen({ userId, onLogout }: HomeProps) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines]           = useState<Routine[]>([]);
  const [checkIns, setCheckIns]           = useState<CheckIn[]>([]);
  const [loading, setLoading]             = useState(true);
  const [showAddModal, setShowAddModal]   = useState(false);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [activeTab, setActiveTab]         = useState(0);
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
        .select('id, name, period_id, start_time, sort_order, created_at')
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

      setRoutines(rows.map((r) => ({
        id: r.id,
        text: r.name,
        completed: (comps ?? []).some((c) => c.routine_id === r.id && c.completed_date === today),
        createdAt: new Date(r.created_at),
        period: r.period_id as RoutinePeriod | undefined,
        startTime: r.start_time ? parseTime(r.start_time) : undefined,
        completionHistory: (comps ?? [])
          .filter((c) => c.routine_id === r.id)
          .map((c) => c.completed_date as string),
      })));

      // ── Load check-ins ───────────────────────────────────────
      const { data: ciRows } = await supabase
        .from('check_ins')
        .select('id, name, description, icon, color, bg_color, target_count, xp_per_log, sort_order, created_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('sort_order');

      const { data: ciLogs } = await supabase
        .from('check_in_logs')
        .select('check_in_id')
        .eq('user_id', userId)
        .eq('logged_date', today);

      setCheckIns((ciRows ?? []).map((ci) => ({
        id:          ci.id as string,
        name:        ci.name as string,
        description: ci.description as string,
        icon:        ci.icon as string,
        color:       ci.color as string,
        bgColor:     ci.bg_color as string,
        targetCount: ci.target_count as number,
        xpPerLog:    ci.xp_per_log as number,
        todayCount:  (ciLogs ?? []).filter((l) => l.check_in_id === ci.id).length,
        createdAt:   new Date(ci.created_at as string),
      })));

      setLoading(false);
    }
    load();
  }, [userId]);

  // ─── data helpers ────────────────────────────────────────────────────────────

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime) => {
      const { data, error } = await supabase
        .from('routines')
        .insert({
          user_id:    userId,
          name:       text,
          period_id:  period ?? null,
          start_time: startTime ? fmtTime(startTime) : null,
          sort_order: routinesRef.current.length,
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
        completionHistory: [],
      };
      const { startNotifId } = await scheduleRoutineNotifications(r);
      r.startNotifId = startNotifId;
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

  const toggleDay = useCallback(async (id: string, dateStr: string) => {
    const today = toDateStr(new Date());
    const routine = routinesRef.current.find((r) => r.id === id);
    if (!routine) return;
    const wasCompleted = (routine.completionHistory ?? []).includes(dateStr);

    // Optimistic update
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const history = r.completionHistory ?? [];
        const newHistory = wasCompleted
          ? history.filter((d) => d !== dateStr)
          : [...history, dateStr];
        return { ...r, completed: newHistory.includes(today), completionHistory: newHistory };
      }),
    );

    // Sync to DB
    if (wasCompleted) {
      await supabase.from('routine_completions')
        .delete()
        .eq('routine_id', id)
        .eq('completed_date', dateStr);
    } else {
      await supabase.from('routine_completions').insert({
        routine_id: id, user_id: userId, completed_date: dateStr,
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

  // ─── check-in helpers ────────────────────────────────────────────────────────

  const logCheckIn = useCallback(async (id: string) => {
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (!ci || ci.todayCount >= ci.targetCount) return;

    // Optimistic
    setCheckIns((prev) =>
      prev.map((c) => c.id === id ? { ...c, todayCount: c.todayCount + 1 } : c),
    );

    await supabase.from('check_in_logs').insert({
      check_in_id: id, user_id: userId, logged_date: toDateStr(new Date()),
    });
  }, [userId]);

  const addCheckIn = useCallback(async (
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number,
  ) => {
    const { data, error } = await supabase
      .from('check_ins')
      .insert({
        user_id: userId, name, description, icon,
        color, bg_color: bgColor, target_count: targetCount,
        sort_order: checkInsRef.current.length,
      })
      .select('id, created_at')
      .single();

    if (error || !data) return;

    setCheckIns((prev) => [...prev, {
      id: data.id as string, name, description, icon, color, bgColor,
      targetCount, xpPerLog: 25, todayCount: 0,
      createdAt: new Date(data.created_at as string),
    }]);
  }, [userId]);

  const deleteCheckIn = useCallback(async (id: string) => {
    setCheckIns((prev) => prev.filter((c) => c.id !== id));
    await supabase.from('check_ins').update({ is_active: false }).eq('id', id);
  }, []);

  // ─── loading screen ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // ─── derived stats ───────────────────────────────────────────────────────────

  const completedCount = routines.filter((r) => r.completed).length;
  const totalCount = routines.length;
  const pct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const remaining = totalCount - completedCount;

  // ─── grouping ────────────────────────────────────────────────────────────────

  const sections = PERIOD_ORDER.map((p) => ({
    period: p,
    config: PERIODS.find((c) => c.key === p)!,
    items: routines
      .filter((r) => r.period === p)
      .sort((a, b) => {
        if (!a.startTime) return 1;
        if (!b.startTime) return -1;
        return (a.startTime.hour * 60 + a.startTime.minute) - (b.startTime.hour * 60 + b.startTime.minute);
      }),
  })).filter((s) => s.items.length > 0);

  const ungrouped = routines.filter((r) => !r.period);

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

            {/* ── Today's Habits (check-ins) ──────────── */}
            <View style={{ marginTop: s(Spacing.lg) }}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                  Today's Habits
                </Text>
                <TouchableOpacity onPress={() => setShowCheckInModal(true)}>
                  <Text style={{ color: colors.primary, fontWeight: '800', fontSize: s(FontSize.sm) }}>
                    + ADD
                  </Text>
                </TouchableOpacity>
              </View>

              {checkIns.length === 0 ? (
                <TouchableOpacity
                  style={[styles.emptyHabits, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => setShowCheckInModal(true)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="add-circle-outline" size={s(28)} color={colors.textMuted} />
                  <Text style={[{ color: colors.textMuted, fontSize: s(FontSize.sm), fontWeight: '600' }]}>
                    Add your first daily habit
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={{ marginTop: s(Spacing.sm), gap: s(Spacing.sm) }}>
                  {Array.from({ length: Math.ceil(checkIns.length / 2) }, (_, row) => {
                    const left  = checkIns[row * 2];
                    const right = checkIns[row * 2 + 1];
                    return (
                      <View key={row} style={{ flexDirection: 'row', gap: s(Spacing.sm) }}>
                        <View style={{ flex: 1 }}>
                          <CheckInCard checkIn={left} onCheckIn={logCheckIn} />
                        </View>
                        <View style={{ flex: 1 }}>
                          {right ? <CheckInCard checkIn={right} onCheckIn={logCheckIn} /> : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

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
                      onDelete={deleteRoutine}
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
                      onDelete={deleteRoutine}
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
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <HabitsScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onToggleDay={toggleDay}
            onDelete={deleteRoutine}
            onAddPress={onFabPress}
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
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <CalendarScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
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
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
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
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <ProfileScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onLogout={onLogout}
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
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onAdd={addRoutine}
      />

      <AddCheckInModal
        visible={showCheckInModal}
        onClose={() => setShowCheckInModal(false)}
        onAdd={addCheckIn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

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

  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },

  navWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },

  emptyHabits: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: Radius.xl,
    paddingVertical: Spacing.lg,
    marginTop: Spacing.sm,
  },
});

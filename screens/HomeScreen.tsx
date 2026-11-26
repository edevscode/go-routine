import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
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
import ChangePasswordScreen from './ChangePasswordScreen';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { type CheckIn } from '../types/checkin';
import {
  cancelLocalHabitNudges,
  cancelRoutineNotifications,
  dismissPresentedNotificationsForRoutine,
  ensureUserProfile,
  rescheduleAllRoutines,
  routineSnoozeId,
  scheduleLocalHabitNudgesOnBackground,
  scheduleRoutineNotifications,
} from '../utils/notifications';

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

interface HomeProps {
  userId: string;
  onLogout: () => void;
  completedRoutineSignal?: { routineIds: string[]; seq: number } | null;
  focusTabSignal?: { tab: number; seq: number } | null;
}

function isMissingOptionalCol(err: { message?: string } | null): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return msg.includes('recurrence_days') || msg.includes('alarm_enabled');
}

export default function HomeScreen({
  userId,
  onLogout,
  completedRoutineSignal,
  focusTabSignal,
}: HomeProps) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines]                 = useState<Routine[]>([]);
  const [checkIns, setCheckIns]                 = useState<CheckIn[]>([]);
  const [loading, setLoading]                   = useState(true);
  const [profile, setProfile]                   = useState<{ displayName: string; avatarUrl: string | null; tagline: string; memberSince: string | null }>({
    displayName: '',
    avatarUrl: null,
    tagline: 'Habit Builder',
    memberSince: null,
  });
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
  const inFlightCheckInsRef = useRef<Set<string>>(new Set());
  const lastLoadedDateRef = useRef<string>(toDateStr(new Date()));

  // ─── initial load ────────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        // Ensure profiles row exists so FK-dependent inserts never fail
        await ensureUserProfile(userId);

        // Active routines (with progressive fallback if optional migration columns aren't applied yet)
        let rows: Array<Record<string, unknown>> | null = null;
        const rRes = await supabase
          .from('routines')
          .select('id, name, period_id, start_time, recurrence_days, alarm_enabled, sort_order, created_at')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('sort_order');

        if (rRes.error && isMissingOptionalCol(rRes.error)) {
          const mid = await supabase
            .from('routines')
            .select('id, name, period_id, start_time, recurrence_days, sort_order, created_at')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('sort_order');
          if (mid.error && isMissingOptionalCol(mid.error)) {
            const base = await supabase
              .from('routines')
              .select('id, name, period_id, start_time, sort_order, created_at')
              .eq('user_id', userId)
              .eq('is_active', true)
              .order('sort_order');
            rows = (base.data as Array<Record<string, unknown>> | null) ?? [];
          } else {
            rows = (mid.data as Array<Record<string, unknown>> | null) ?? [];
          }
        } else {
          rows = (rRes.data as Array<Record<string, unknown>> | null) ?? [];
        }

        // Last 90 days of completions
        const since = new Date();
        since.setDate(since.getDate() - 90);
        const { data: comps } = await supabase
          .from('routine_completions')
          .select('routine_id, completed_date')
          .eq('user_id', userId)
          .gte('completed_date', toDateStr(since));

        const today = toDateStr(new Date());

        const loadedRoutines: Routine[] = rows.map((r) => ({
          id: r.id as string,
          text: r.name as string,
          completed: (comps ?? []).some((c) => c.routine_id === r.id && c.completed_date === today),
          createdAt: new Date(r.created_at as string),
          period: (r.period_id as RoutinePeriod | null) ?? undefined,
          startTime: r.start_time ? parseTime(r.start_time as string) : undefined,
          recurrenceDays: (r.recurrence_days as number[] | null | undefined) ?? undefined,
          alarmEnabled: r.alarm_enabled === undefined || r.alarm_enabled === null ? true : Boolean(r.alarm_enabled),
          completionHistory: (comps ?? [])
            .filter((c) => c.routine_id === r.id)
            .map((c) => c.completed_date as string),
        }));
        if (!cancelled) setRoutines(loadedRoutines);

        // Load check-ins with 30-day log history (with fallback if recurrence_days isn't migrated)
        let ciRows: Array<Record<string, unknown>> | null = null;
        const ciRes = await supabase
          .from('check_ins')
          .select('id, name, description, icon, color, bg_color, target_count, xp_per_log, recurrence_days, sort_order, created_at')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('sort_order');

        if (ciRes.error && isMissingOptionalCol(ciRes.error)) {
          const fallback = await supabase
            .from('check_ins')
            .select('id, name, description, icon, color, bg_color, target_count, xp_per_log, sort_order, created_at')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('sort_order');
          ciRows = (fallback.data as Array<Record<string, unknown>> | null) ?? [];
        } else {
          ciRows = (ciRes.data as Array<Record<string, unknown>> | null) ?? [];
        }

        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const { data: allCiLogs } = await supabase
          .from('check_in_logs')
          .select('check_in_id, logged_date')
          .eq('user_id', userId)
          .gte('logged_date', toDateStr(thirtyDaysAgo));

        const logCounts = new Map<string, number>();
        (allCiLogs ?? []).forEach((l) => {
          const key = `${l.check_in_id as string}::${l.logged_date as string}`;
          logCounts.set(key, (logCounts.get(key) ?? 0) + 1);
        });

        const loadedCheckIns: CheckIn[] = ciRows.map((ci) => {
          const id         = ci.id as string;
          const todayCount = logCounts.get(`${id}::${today}`) ?? 0;
          const target     = ci.target_count as number;
          const completionHistory: string[] = [];
          logCounts.forEach((count, key) => {
            if (key.startsWith(`${id}::`) && count >= target) {
              completionHistory.push(key.split('::')[1]);
            }
          });
          return {
            id,
            name:           ci.name as string,
            description:    ci.description as string,
            icon:           ci.icon as string,
            color:          ci.color as string,
            bgColor:        ci.bg_color as string,
            targetCount:    target,
            xpPerLog:       ci.xp_per_log as number,
            recurrenceDays: (ci.recurrence_days as number[] | null | undefined) ?? undefined,
            todayCount,
            completionHistory,
            createdAt:      new Date(ci.created_at as string),
          };
        });

        if (!cancelled) {
          setCheckIns(loadedCheckIns);
          lastLoadedDateRef.current = today;
        }

        // Profile
        const { data: prof } = await supabase
          .from('profiles')
          .select('display_name, avatar_url, tagline, member_since')
          .eq('id', userId)
          .maybeSingle();
        if (!cancelled && prof) {
          setProfile({
            displayName: (prof.display_name as string) || '',
            avatarUrl: (prof.avatar_url as string | null) ?? null,
            tagline: (prof.tagline as string) || 'Habit Builder',
            memberSince: (prof.member_since as string | null) ?? null,
          });
        }

        // Reschedule native full-screen routine alarms in the background
        rescheduleAllRoutines(loadedRoutines)
          .then((notifIdMap) => {
            if (cancelled || Object.keys(notifIdMap).length === 0) return;
            setRoutines((prev) =>
              prev.map((r) => (notifIdMap[r.id] ? { ...r, startNotifIds: notifIdMap[r.id] } : r)),
            );
          })
          .catch(() => {});
      } catch (e) {
        console.warn('[HomeScreen] load error:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [userId]);

  // Sync local UI state when user marks routine(s) done via notification or native AlarmActivity
  useEffect(() => {
    if (!completedRoutineSignal || completedRoutineSignal.routineIds.length === 0) return;
    const idSet = new Set(completedRoutineSignal.routineIds);
    const today = toDateStr(new Date());
    setRoutines((prev) =>
      prev.map((r) => {
        if (!idSet.has(r.id)) return r;
        const history = r.completionHistory ?? [];
        const newHistory = history.includes(today) ? history : [...history, today];
        return { ...r, completed: true, completionHistory: newHistory };
      }),
    );
  }, [completedRoutineSignal]);

  // Jump to the target tab when user taps a routine alarm or habit reminder notification
  useEffect(() => {
    if (focusTabSignal) {
      setShowSettings(false);
      setShowChangePassword(false);
      setActiveTab(focusTabSignal.tab);
    }
  }, [focusTabSignal]);

  // Handle Android hardware Back button across overlays & tabs
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showChangePassword) {
        setShowChangePassword(false);
        return true;
      }
      if (showSettings) {
        setShowSettings(false);
        return true;
      }
      if (activeTab !== 0) {
        setActiveTab(0);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showChangePassword, showSettings, activeTab]);

  // Handle midnight rollover + hourly habit inactivity local fallback on app background/foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        cancelLocalHabitNudges().catch(() => {});
        const nowToday = toDateStr(new Date());
        if (nowToday !== lastLoadedDateRef.current) {
          lastLoadedDateRef.current = nowToday;
          setRoutines((prev) =>
            prev.map((r) => ({
              ...r,
              completed: (r.completionHistory ?? []).includes(nowToday),
            })),
          );
          setCheckIns((prev) => prev.map((c) => ({ ...c, todayCount: 0 })));
        }
      } else {
        scheduleLocalHabitNudgesOnBackground(checkInsRef.current).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // ─── data helpers ────────────────────────────────────────────────────────────

  const addRoutine = useCallback(
    async (
      text: string,
      period?: RoutinePeriod,
      startTime?: RoutineTime,
      recurrenceDays?: number[],
      alarmEnabled = true,
    ) => {
      await ensureUserProfile(userId);

      const baseRow = {
        user_id:    userId,
        name:       text,
        period_id:  period ?? null,
        start_time: startTime ? fmtTime(startTime) : null,
        sort_order: routinesRef.current.length,
      };

      let res = await supabase
        .from('routines')
        .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null, alarm_enabled: alarmEnabled })
        .select('id, created_at')
        .single();

      if (res.error && isMissingOptionalCol(res.error)) {
        res = await supabase
          .from('routines')
          .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null })
          .select('id, created_at')
          .single();
        if (res.error && isMissingOptionalCol(res.error)) {
          res = await supabase
            .from('routines')
            .insert(baseRow)
            .select('id, created_at')
            .single();
        }
      }

      if (res.error || !res.data) {
        Alert.alert('Could not add routine', res.error?.message ?? 'Please check your connection and try again.');
        return;
      }

      const r: Routine = {
        id: res.data.id as string,
        text,
        completed: false,
        createdAt: new Date(res.data.created_at as string),
        period,
        startTime,
        recurrenceDays,
        alarmEnabled,
        completionHistory: [],
      };

      setRoutines((prev) => [r, ...prev]);

      if (alarmEnabled) {
        scheduleRoutineNotifications(r)
          .then(({ startNotifIds }) => {
            setRoutines((prev) =>
              prev.map((item) => (item.id === r.id ? { ...item, startNotifIds } : item)),
            );
          })
          .catch(() => {});
      }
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
      await supabase.from('routine_completions').upsert(
        { routine_id: id, user_id: userId, completed_date: today },
        { onConflict: 'routine_id,completed_date' },
      );
      Notifications.cancelScheduledNotificationAsync(routineSnoozeId(id)).catch(() => {});
      dismissPresentedNotificationsForRoutine(id).catch(() => {});
    }
  }, [userId]);

  const deleteRoutine = useCallback(async (id: string) => {
    const target = routinesRef.current.find((r) => r.id === id);
    setRoutines((prev) => prev.filter((r) => r.id !== id));
    cancelRoutineNotifications(target ?? id).catch(() => {});
    const { error } = await supabase.from('routines').update({ is_active: false }).eq('id', id);
    if (error) {
      Alert.alert('Could not delete routine', error.message);
      if (target) setRoutines((prev) => [target, ...prev]);
    }
  }, []);

  const editRoutine = useCallback((id: string) => {
    const r = routinesRef.current.find((x) => x.id === id);
    if (r) setEditingRoutine(r);
  }, []);

  const updateRoutine = useCallback(async (
    id: string,
    text: string,
    period: RoutinePeriod,
    startTime: RoutineTime,
    recurrenceDays?: number[],
    alarmEnabled = true,
  ) => {
    const existing = routinesRef.current.find((r) => r.id === id);

    // Update UI & close modal immediately
    setRoutines((prev) =>
      prev.map((r) => (r.id === id ? { ...r, text, period, startTime, recurrenceDays, alarmEnabled } : r)),
    );
    setEditingRoutine(null);

    const basePatch = { name: text, period_id: period, start_time: fmtTime(startTime) };
    let { error } = await supabase
      .from('routines')
      .update({ ...basePatch, recurrence_days: recurrenceDays ?? null, alarm_enabled: alarmEnabled })
      .eq('id', id);

    if (error && isMissingOptionalCol(error)) {
      const mid = await supabase
        .from('routines')
        .update({ ...basePatch, recurrence_days: recurrenceDays ?? null })
        .eq('id', id);
      error = mid.error;
      if (error && isMissingOptionalCol(error)) {
        const retry = await supabase.from('routines').update(basePatch).eq('id', id);
        error = retry.error;
      }
    }

    if (error) {
      Alert.alert('Could not update routine', error.message);
      if (existing) {
        setRoutines((prev) => prev.map((r) => (r.id === id ? existing : r)));
      }
      return;
    }

    // Arm or cancel the native full-screen alarm based on alarmEnabled
    if (alarmEnabled) {
      scheduleRoutineNotifications({
        id,
        text,
        completed: existing?.completed ?? false,
        createdAt: existing?.createdAt ?? new Date(),
        period,
        startTime,
        recurrenceDays,
        alarmEnabled,
      })
        .then(({ startNotifIds }) => {
          setRoutines((prev) =>
            prev.map((r) => (r.id === id ? { ...r, startNotifIds } : r)),
          );
        })
        .catch(() => {});
    } else {
      cancelRoutineNotifications(existing ?? id).catch(() => {});
      setRoutines((prev) =>
        prev.map((r) => (r.id === id ? { ...r, startNotifIds: [] } : r)),
      );
    }
  }, []);

  // ─── check-in helpers ────────────────────────────────────────────────────────

  const logCheckIn = useCallback(async (id: string) => {
    if (inFlightCheckInsRef.current.has(id)) return;
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (!ci || ci.todayCount >= ci.targetCount) return;

    inFlightCheckInsRef.current.add(id);
    const today     = toDateStr(new Date());
    const newCount  = ci.todayCount + 1;
    const hitTarget = newCount >= ci.targetCount;

    setCheckIns((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const history = hitTarget && !c.completionHistory.includes(today)
          ? [...c.completionHistory, today]
          : c.completionHistory;
        return { ...c, todayCount: newCount, completionHistory: history };
      }),
    );

    try {
      const { error } = await supabase.from('check_in_logs').insert({
        check_in_id: id, user_id: userId, logged_date: today,
      });
      if (error) {
        Alert.alert('Could not save check-in', error.message);
        // Roll back optimistic increment on DB failure
        setCheckIns((prev) =>
          prev.map((c) => (c.id === id ? ci : c)),
        );
      }
    } finally {
      inFlightCheckInsRef.current.delete(id);
    }
  }, [userId]);

  const addCheckIn = useCallback(async (
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number, recurrenceDays?: number[],
  ) => {
    await ensureUserProfile(userId);

    const baseRow = {
      user_id: userId, name, description, icon,
      color, bg_color: bgColor, target_count: targetCount,
      sort_order: checkInsRef.current.length,
    };

    let res = await supabase
      .from('check_ins')
      .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null })
      .select('id, created_at')
      .single();

    if (res.error && isMissingOptionalCol(res.error)) {
      res = await supabase
        .from('check_ins')
        .insert(baseRow)
        .select('id, created_at')
        .single();
    }

    if (res.error || !res.data) {
      Alert.alert('Could not add habit', res.error?.message ?? 'Please try again.');
      return;
    }

    setCheckIns((prev) => [...prev, {
      id: res.data!.id as string, name, description, icon, color, bgColor,
      targetCount, xpPerLog: 25, todayCount: 0,
      recurrenceDays,
      completionHistory: [],
      createdAt: new Date(res.data!.created_at as string),
    }]);
  }, [userId]);

  const deleteCheckIn = useCallback(async (id: string) => {
    const target = checkInsRef.current.find((c) => c.id === id);
    setCheckIns((prev) => prev.filter((c) => c.id !== id));
    const { error } = await supabase.from('check_ins').update({ is_active: false }).eq('id', id);
    if (error) {
      Alert.alert('Could not delete habit', error.message);
      if (target) setCheckIns((prev) => [...prev, target]);
    }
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
    const existing = checkInsRef.current.find((c) => c.id === id);
    setCheckIns((prev) =>
      prev.map((c) => c.id === id ? { ...c, name, description, icon, color, bgColor, targetCount, recurrenceDays } : c),
    );
    setEditingCheckIn(null);

    const basePatch = { name, description, icon, color, bg_color: bgColor, target_count: targetCount };
    let { error } = await supabase
      .from('check_ins')
      .update({ ...basePatch, recurrence_days: recurrenceDays ?? null })
      .eq('id', id);

    if (error && isMissingOptionalCol(error)) {
      const retry = await supabase.from('check_ins').update(basePatch).eq('id', id);
      error = retry.error;
    }

    if (error) {
      Alert.alert('Could not update habit', error.message);
      if (existing) {
        setCheckIns((prev) => prev.map((c) => (c.id === id ? existing : c)));
      }
    }
  }, []);

  const updateProfile = useCallback(async (displayName: string, avatarUrl?: string) => {
    await ensureUserProfile(userId);
    const patch: Record<string, string> = { display_name: displayName, updated_at: new Date().toISOString() };
    if (avatarUrl !== undefined) patch.avatar_url = avatarUrl;
    const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
    if (error) {
      Alert.alert('Could not update profile', error.message);
      return;
    }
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

  const topPad = Platform.OS === 'android'
    ? Math.max(insets.top, StatusBar.currentHeight ?? 24)
    : insets.top;
  const BOTTOM_NAV_H = 60 + Math.max(insets.bottom, 8);

  const headerBlock = (
    <>
      <View style={{ height: topPad }} />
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
                  ? routines.length > 0
                    ? 'No routines scheduled for today.'
                    : 'Add your first routine below.'
                  : remaining === 0
                  ? 'All done! Great work today 🎉'
                  : `${remaining} habit${remaining !== 1 ? 's' : ''} remaining today.`}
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
          <View style={{ height: topPad }} />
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
          <View style={{ height: topPad }} />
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
          <View style={{ height: topPad }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
          </View>
          <StatsScreen routines={routines} scrollPadBottom={BOTTOM_NAV_H + 80} />
        </>
      )}

      {/* ── Tab 4: Profile ──────────────────────────────── */}
      {activeTab === 4 && (
        <>
          <View style={{ height: topPad }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
            <TouchableOpacity
              style={[styles.profileGearBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => setShowSettings(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="settings-sharp" size={s(24)} color={colors.primary} />
            </TouchableOpacity>
          </View>
          <ProfileScreen
            userId={userId}
            routines={routines}
            displayName={profile.displayName}
            avatarUrl={profile.avatarUrl}
            tagline={profile.tagline}
            memberSince={profile.memberSince}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onLogout={onLogout}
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
        initialValues={editingRoutine ? {
          text: editingRoutine.text,
          startTime: editingRoutine.startTime,
          recurrenceDays: editingRoutine.recurrenceDays,
          alarmEnabled: editingRoutine.alarmEnabled,
        } : undefined}
        onClose={() => { setShowAddModal(false); setEditingRoutine(null); }}
        onAdd={addRoutine}
        onSave={updateRoutine}
      />

      {/* ── Settings overlay ─────────────────────────── */}
      {showSettings && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.background }]}>
          <View style={{ height: topPad }} />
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
            onChangePassword={() => setShowChangePassword(true)}
          />
        </View>
      )}

      {/* ── Change password overlay ──────────────────── */}
      {showChangePassword && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.background, zIndex: 110 }]}>
          <ChangePasswordScreen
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
  profileGearBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 3,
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

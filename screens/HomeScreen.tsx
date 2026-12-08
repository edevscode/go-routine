import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Image,
  InteractionManager,
  Platform,
  RefreshControl,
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
import BottomNav from '../components/BottomNav';
import TimelineItem from '../components/TimelineItem';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { type CheckIn } from '../types/checkin';
import {
  type CachedProfile,
  fetchHomeData,
  flushHomeCache,
  getMemoryHomeCache,
  invalidateHomeCache,
  readHomeCache,
  toLocalDateStr,
  writeHomeCache,
} from '../utils/cache';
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

// Lazy-load secondary tabs & modals so cold boot only evaluates Tab 0 + BottomNav;
// we then prefetch these modules right after first paint so tab switches feel instant!
const loadAddRoutineInput      = () => import('../components/AddRoutineInput');
const loadAddCheckInModal      = () => import('../components/AddCheckInModal');
const loadHabitsScreen         = () => import('./HabitsScreen');
const loadCalendarScreen       = () => import('./CalendarScreen');
const loadStatsScreen          = () => import('./StatsScreen');
const loadProfileScreen        = () => import('./ProfileScreen');
const loadSettingsScreen       = () => import('./SettingsScreen');
const loadChangePasswordScreen = () => import('./ChangePasswordScreen');

const AddRoutineInput      = lazy(loadAddRoutineInput);
const AddCheckInModal      = lazy(loadAddCheckInModal);
const HabitsScreen         = lazy(loadHabitsScreen);
const CalendarScreen       = lazy(loadCalendarScreen);
const StatsScreen          = lazy(loadStatsScreen);
const ProfileScreen        = lazy(loadProfileScreen);
const SettingsScreen       = lazy(loadSettingsScreen);
const ChangePasswordScreen = lazy(loadChangePasswordScreen);

// Lightweight 108×108 header icon (~5.7 KB vs 1024×1024 app icon)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AVATAR = require('../assets/icon-header.png') as number;
const PERIOD_ORDER: RoutinePeriod[] = ['morning', 'afternoon', 'evening', 'night'];

function toDateStr(d: Date): string {
  return toLocalDateStr(d);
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
  authReadySeq?: number;
  authCheckDone?: boolean;
}

function isMissingOptionalCol(err: { message?: string } | null): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return msg.includes('recurrence_days') || msg.includes('alarm_enabled');
}

function isMissingProfileFk(err: { code?: string; message?: string } | null): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return err?.code === '23503' || msg.includes('foreign key') || msg.includes('profiles');
}

function generateUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function HomeScreen({
  userId,
  onLogout,
  completedRoutineSignal,
  focusTabSignal,
  authReadySeq = 0,
  authCheckDone = false,
}: HomeProps) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  // Hydrate synchronously from memoryCache (pre-warmed during App.tsx boot) so frame 1
  // renders the full timeline immediately with ZERO loading spinner!
  const initialCacheRef = useRef(getMemoryHomeCache(userId));
  const [routines, setRoutines] = useState<Routine[]>(
    () => initialCacheRef.current?.snapshot.routines ?? [],
  );
  const [checkIns, setCheckIns] = useState<CheckIn[]>(
    () => initialCacheRef.current?.snapshot.checkIns ?? [],
  );
  const [loading, setLoading] = useState<boolean>(() => !initialCacheRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<CachedProfile>(
    () =>
      initialCacheRef.current?.snapshot.profile ?? {
        displayName: '',
        avatarUrl: null,
        tagline: 'Habit Builder',
        memberSince: null,
      },
  );
  const [showAddModal, setShowAddModal]         = useState(false);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [editingRoutine, setEditingRoutine]     = useState<Routine | null>(null);
  const [editingCheckIn, setEditingCheckIn]     = useState<CheckIn | null>(null);
  const [mountedRoutineModal, setMountedRoutineModal] = useState(false);
  const [mountedCheckInModal, setMountedCheckInModal] = useState(false);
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
  // Serializes background DB mutations per item ID so rapid taps & add->edit/log
  // always execute in strict order while UI stays 100% instant (0 ms).
  const itemWriteQueuesRef = useRef<Map<string, Promise<void>>>(new Map());
  const enqueueItemOp = useCallback((itemId: string, op: () => Promise<void>) => {
    const prev = itemWriteQueuesRef.current.get(itemId) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(op);
    itemWriteQueuesRef.current.set(itemId, next);
    next.finally(() => {
      if (itemWriteQueuesRef.current.get(itemId) === next) {
        itemWriteQueuesRef.current.delete(itemId);
      }
    });
  }, []);
  const handleOpenMenu  = useCallback((id: string) => setOpenMenuId(id), []);
  const handleCloseMenu = useCallback(() => setOpenMenuId(null), []);
  const lastLoadedDateRef = useRef<string>(
    initialCacheRef.current?.snapshot.savedDate ?? toDateStr(new Date()),
  );
  const cacheHydratedRef  = useRef(Boolean(initialCacheRef.current));
  const lastFetchedAtRef  = useRef<number>(initialCacheRef.current?.snapshot.fetchedAt ?? 0);

  // Lazy-mount modals only on first open (stays mounted after so exit animations stay smooth)
  useEffect(() => {
    if ((showAddModal || editingRoutine !== null) && !mountedRoutineModal) {
      setMountedRoutineModal(true);
    }
  }, [showAddModal, editingRoutine, mountedRoutineModal]);

  useEffect(() => {
    if ((showCheckInModal || editingCheckIn !== null) && !mountedCheckInModal) {
      setMountedCheckInModal(true);
    }
  }, [showCheckInModal, editingCheckIn, mountedCheckInModal]);

  // Keep local TTL cache in sync after any user mutation (preserves server fetch time & stale flag)
  useEffect(() => {
    if (!cacheHydratedRef.current) return;
    writeHomeCache(userId, routines, checkIns, profile, {
      fetchedAt: lastFetchedAtRef.current || Date.now(),
    });
  }, [userId, routines, checkIns, profile]);

  // Prefetch secondary tab JS bundles & modals right after first paint so tab switching is instant
  useEffect(() => {
    if (loading) return;
    const handle = InteractionManager.runAfterInteractions(() => {
      loadHabitsScreen().catch(() => {});
      loadCalendarScreen().catch(() => {});
      loadAddRoutineInput().catch(() => {});
      loadAddCheckInModal().catch(() => {});
      setTimeout(() => {
        loadStatsScreen().catch(() => {});
        loadProfileScreen().catch(() => {});
        loadSettingsScreen().catch(() => {});
      }, 300);
    });
    return () => handle.cancel();
  }, [loading]);

  // Prefetch user avatar image into native image cache so Profile tab opens with zero flash
  useEffect(() => {
    if (profile.avatarUrl) {
      Image.prefetch(profile.avatarUrl).catch(() => {});
    }
  }, [profile.avatarUrl]);

  // ─── revalidate helper (shared by cold start, pull-to-refresh & stale foreground resume) ──

  const syncFromServer = useCallback(
    async (opts?: { force?: boolean; rescheduleAlarms?: boolean }) => {
      const snap = await fetchHomeData(userId, { force: opts?.force });
      cacheHydratedRef.current = true;
      lastFetchedAtRef.current = snap.fetchedAt;
      lastLoadedDateRef.current = snap.savedDate;
      setRoutines(snap.routines);
      setCheckIns(snap.checkIns);
      setProfile(snap.profile);

      if (opts?.rescheduleAlarms) {
        InteractionManager.runAfterInteractions(() => {
          rescheduleAllRoutines(snap.routines)
            .then((notifIdMap) => {
              if (Object.keys(notifIdMap).length === 0) return;
              setRoutines((prev) =>
                prev.map((r) => (notifIdMap[r.id] ? { ...r, startNotifIds: notifIdMap[r.id] } : r)),
              );
            })
            .catch(() => {});
        });
      }
    },
    [userId],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invalidateHomeCache(userId);
      await syncFromServer({ force: true, rescheduleAlarms: true });
    } catch (e) {
      console.warn('[HomeScreen] refresh error:', e);
    } finally {
      setRefreshing(false);
    }
  }, [userId, syncFromServer]);

  // ─── initial load (instant cache hydration + silent sync once live JWT is ready) ──

  // Fallback disk cache read in case HomeScreen mounted without memoryCache pre-warmed
  useEffect(() => {
    if (cacheHydratedRef.current) return;
    let cancelled = false;
    readHomeCache(userId)
      .then((cached) => {
        if (!cancelled && cached && !cacheHydratedRef.current) {
          cacheHydratedRef.current = true;
          lastFetchedAtRef.current = cached.snapshot.fetchedAt;
          lastLoadedDateRef.current = cached.snapshot.savedDate;
          setRoutines(cached.snapshot.routines);
          setCheckIns(cached.snapshot.checkIns);
          setProfile(cached.snapshot.profile);
          setLoading(false);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Silent server sync whenever a valid/refreshed JWT is ready (never blocks frame 1 paint)
  useEffect(() => {
    let cancelled = false;

    // Wait for background JWT refresh if cached token was expired on boot;
    // if auth check finished offline with no cache, still clear the spinner cleanly.
    if (authReadySeq === 0) {
      if (authCheckDone) setLoading(false);
      return;
    }

    async function sync() {
      try {
        // Joins App.tsx's already in-flight prefetchHomeData(userId) request (zero duplicate call!)
        const snap = await fetchHomeData(userId);
        if (!cancelled) {
          cacheHydratedRef.current = true;
          lastFetchedAtRef.current = snap.fetchedAt;
          lastLoadedDateRef.current = snap.savedDate;
          setRoutines(snap.routines);
          setCheckIns(snap.checkIns);
          setProfile(snap.profile);
          setLoading(false);

          InteractionManager.runAfterInteractions(() => {
            if (cancelled) return;
            rescheduleAllRoutines(snap.routines)
              .then((notifIdMap) => {
                if (cancelled || Object.keys(notifIdMap).length === 0) return;
                setRoutines((prev) =>
                  prev.map((r) => (notifIdMap[r.id] ? { ...r, startNotifIds: notifIdMap[r.id] } : r)),
                );
              })
              .catch(() => {});
          });
        }
      } catch (e) {
        console.warn('[HomeScreen] load error:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    sync();
    return () => {
      cancelled = true;
    };
  }, [userId, authReadySeq, authCheckDone]);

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

  // Handle midnight rollover, stale-TTL cache revalidation & local habit nudge fallback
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
          // Midnight crossed -> invalidate cache & refresh silently from server
          invalidateHomeCache(userId)
            .then(() => syncFromServer({ force: true }))
            .catch(() => {});
          return;
        }

        // Revalidate silently if cache was invalidated or exceeded the 5-minute soft TTL
        readHomeCache(userId)
          .then((cached) => {
            if (!cached || cached.stale) {
              syncFromServer({ force: true }).catch(() => {});
            }
          })
          .catch(() => {});
      } else {
        flushHomeCache(userId);
        scheduleLocalHabitNudgesOnBackground(checkInsRef.current).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [userId, syncFromServer]);

  // ─── data helpers ────────────────────────────────────────────────────────────

  const addRoutine = useCallback(
    (
      text: string,
      period?: RoutinePeriod,
      startTime?: RoutineTime,
      recurrenceDays?: number[],
      alarmEnabled = true,
    ) => {
      const id = generateUuid();
      const now = new Date();
      const sortOrder = routinesRef.current.length;
      const newRoutine: Routine = {
        id,
        text,
        completed: false,
        createdAt: now,
        period,
        startTime,
        recurrenceDays,
        alarmEnabled,
        completionHistory: [],
      };

      // 1. Instant 0 ms optimistic paint
      routinesRef.current = [newRoutine, ...routinesRef.current];
      setRoutines((prev) => [newRoutine, ...prev]);

      // 2. Arm native alarm right away in background
      if (alarmEnabled && startTime) {
        scheduleRoutineNotifications(newRoutine)
          .then(({ startNotifIds }) => {
            setRoutines((prev) =>
              prev.map((item) => (item.id === id ? { ...item, startNotifIds } : item)),
            );
          })
          .catch(() => {});
      }

      // 3. Persist to Supabase in background (serialized per item ID)
      enqueueItemOp(id, async () => {
        const baseRow = {
          id,
          user_id:    userId,
          name:       text,
          period_id:  period ?? null,
          start_time: startTime ? fmtTime(startTime) : null,
          sort_order: sortOrder,
        };

        const runInsert = async () => {
          let res = await supabase
            .from('routines')
            .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null, alarm_enabled: alarmEnabled });
          if (res.error && isMissingOptionalCol(res.error)) {
            res = await supabase
              .from('routines')
              .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null });
            if (res.error && isMissingOptionalCol(res.error)) {
              res = await supabase.from('routines').insert(baseRow);
            }
          }
          return res;
        };

        let res = await runInsert();
        if (res.error && isMissingProfileFk(res.error)) {
          await ensureUserProfile(userId);
          res = await runInsert();
        }

        if (res.error) {
          Alert.alert('Could not add routine', res.error.message ?? 'Please check your connection and try again.');
          setRoutines((prev) => prev.filter((item) => item.id !== id));
          cancelRoutineNotifications(newRoutine).catch(() => {});
          invalidateHomeCache(userId).catch(() => {});
        }
      });
    },
    [userId, enqueueItemOp],
  );

  const toggleRoutine = useCallback((id: string) => {
    const today = toDateStr(new Date());
    const routine = routinesRef.current.find((r) => r.id === id);
    if (!routine) return;
    const wasCompleted = routine.completed;

    // 1. Instant 0 ms optimistic update (sync ref immediately so rapid taps stay exact)
    const nextList = routinesRef.current.map((r) => {
      if (r.id !== id) return r;
      const history = r.completionHistory ?? [];
      const newHistory = wasCompleted
        ? history.filter((d) => d !== today)
        : [...history.filter((d) => d !== today), today];
      return { ...r, completed: !wasCompleted, completionHistory: newHistory };
    });
    routinesRef.current = nextList;
    setRoutines(nextList);

    if (!wasCompleted) {
      Notifications.cancelScheduledNotificationAsync(routineSnoozeId(id)).catch(() => {});
      dismissPresentedNotificationsForRoutine(id).catch(() => {});
    }

    // 2. Sync to DB in strict per-routine order (never blocks UI or races out-of-order)
    enqueueItemOp(id, async () => {
      if (wasCompleted) {
        const { error } = await supabase.from('routine_completions')
          .delete()
          .eq('routine_id', id)
          .eq('completed_date', today);
        if (error) invalidateHomeCache(userId).catch(() => {});
      } else {
        const { error } = await supabase.from('routine_completions').upsert(
          { routine_id: id, user_id: userId, completed_date: today },
          { onConflict: 'routine_id,completed_date' },
        );
        if (error) invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  const deleteRoutine = useCallback((id: string) => {
    const target = routinesRef.current.find((r) => r.id === id);
    routinesRef.current = routinesRef.current.filter((r) => r.id !== id);
    setRoutines((prev) => prev.filter((r) => r.id !== id));
    cancelRoutineNotifications(target ?? id).catch(() => {});

    enqueueItemOp(id, async () => {
      const { error } = await supabase.from('routines').update({ is_active: false }).eq('id', id);
      if (error) {
        Alert.alert('Could not delete routine', error.message);
        if (target) setRoutines((prev) => [target, ...prev]);
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  const editRoutine = useCallback((id: string) => {
    const r = routinesRef.current.find((x) => x.id === id);
    if (r) setEditingRoutine(r);
  }, []);

  const updateRoutine = useCallback((
    id: string,
    text: string,
    period: RoutinePeriod,
    startTime: RoutineTime,
    recurrenceDays?: number[],
    alarmEnabled = true,
  ) => {
    const existing = routinesRef.current.find((r) => r.id === id);

    // 1. Update UI & close modal immediately (0 ms)
    const nextList = routinesRef.current.map((r) =>
      r.id === id ? { ...r, text, period, startTime, recurrenceDays, alarmEnabled } : r,
    );
    routinesRef.current = nextList;
    setRoutines(nextList);
    setEditingRoutine(null);

    // 2. Arm or cancel native alarm in background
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

    // 3. Persist patch in background
    enqueueItemOp(id, async () => {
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
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  // ─── check-in helpers ────────────────────────────────────────────────────────

  const logCheckIn = useCallback((id: string) => {
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (!ci || ci.todayCount >= ci.targetCount) return;

    const today     = toDateStr(new Date());
    const newCount  = ci.todayCount + 1;
    const hitTarget = newCount >= ci.targetCount;

    // 1. Instant 0 ms optimistic increment — zero network lockout on consecutive taps!
    const nextList = checkInsRef.current.map((c) => {
      if (c.id !== id) return c;
      const history = hitTarget && !c.completionHistory.includes(today)
        ? [...c.completionHistory, today]
        : c.completionHistory;
      return { ...c, todayCount: newCount, completionHistory: history };
    });
    checkInsRef.current = nextList;
    setCheckIns(nextList);

    // 2. Persist log in background via per-habit serial queue
    enqueueItemOp(id, async () => {
      const { error } = await supabase.from('check_in_logs').insert({
        check_in_id: id, user_id: userId, logged_date: today,
      });
      if (error) {
        Alert.alert('Could not save check-in', error.message);
        setCheckIns((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            const rolledCount = Math.max(0, c.todayCount - 1);
            const rolledHistory =
              rolledCount < c.targetCount
                ? c.completionHistory.filter((d) => d !== today)
                : c.completionHistory;
            return { ...c, todayCount: rolledCount, completionHistory: rolledHistory };
          }),
        );
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  const addCheckIn = useCallback((
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number, recurrenceDays?: number[],
  ) => {
    const id = generateUuid();
    const sortOrder = checkInsRef.current.length;
    const newCheckIn: CheckIn = {
      id,
      name,
      description,
      icon,
      color,
      bgColor,
      targetCount,
      xpPerLog: 25,
      todayCount: 0,
      recurrenceDays,
      completionHistory: [],
      createdAt: new Date(),
    };

    // 1. Instant 0 ms optimistic paint
    checkInsRef.current = [...checkInsRef.current, newCheckIn];
    setCheckIns((prev) => [...prev, newCheckIn]);

    // 2. Persist to Supabase in background (serialized per habit ID so immediate check-ins work!)
    enqueueItemOp(id, async () => {
      const baseRow = {
        id,
        user_id: userId,
        name,
        description,
        icon,
        color,
        bg_color: bgColor,
        target_count: targetCount,
        sort_order: sortOrder,
      };

      const runInsert = async () => {
        let res = await supabase
          .from('check_ins')
          .insert({ ...baseRow, recurrence_days: recurrenceDays ?? null });
        if (res.error && isMissingOptionalCol(res.error)) {
          res = await supabase.from('check_ins').insert(baseRow);
        }
        return res;
      };

      let res = await runInsert();
      if (res.error && isMissingProfileFk(res.error)) {
        await ensureUserProfile(userId);
        res = await runInsert();
      }

      if (res.error) {
        Alert.alert('Could not add habit', res.error.message ?? 'Please try again.');
        setCheckIns((prev) => prev.filter((c) => c.id !== id));
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  const deleteCheckIn = useCallback((id: string) => {
    const target = checkInsRef.current.find((c) => c.id === id);
    checkInsRef.current = checkInsRef.current.filter((c) => c.id !== id);
    setCheckIns((prev) => prev.filter((c) => c.id !== id));

    enqueueItemOp(id, async () => {
      const { error } = await supabase.from('check_ins').update({ is_active: false }).eq('id', id);
      if (error) {
        Alert.alert('Could not delete habit', error.message);
        if (target) setCheckIns((prev) => [...prev, target]);
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

  const editCheckIn = useCallback((id: string) => {
    const ci = checkInsRef.current.find((c) => c.id === id);
    if (ci) setEditingCheckIn(ci);
  }, []);

  const updateCheckIn = useCallback((
    id: string,
    name: string, description: string,
    icon: string, color: string, bgColor: string,
    targetCount: number, recurrenceDays?: number[],
  ) => {
    const existing = checkInsRef.current.find((c) => c.id === id);
    const nextList = checkInsRef.current.map((c) =>
      c.id === id ? { ...c, name, description, icon, color, bgColor, targetCount, recurrenceDays } : c,
    );
    checkInsRef.current = nextList;
    setCheckIns(nextList);
    setEditingCheckIn(null);

    enqueueItemOp(id, async () => {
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
        invalidateHomeCache(userId).catch(() => {});
      }
    });
  }, [userId, enqueueItemOp]);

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

  // ─── derived stats & grouping (memoized so unrelated UI state never re-sorts) ──

  const todayRoutines = useMemo(
    () => routines.filter((r) => isScheduledToday(r.recurrenceDays)),
    [routines],
  );
  const todayCheckIns = useMemo(
    () => checkIns.filter((ci) => isScheduledToday(ci.recurrenceDays)),
    [checkIns],
  );
  const completedCount = useMemo(
    () => todayRoutines.filter((r) => r.completed).length,
    [todayRoutines],
  );
  const totalCount = todayRoutines.length;
  const pct        = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const remaining  = totalCount - completedCount;

  const sections = useMemo(
    () =>
      PERIOD_ORDER.map((p) => ({
        period: p,
        config: PERIODS.find((c) => c.key === p)!,
        items: todayRoutines
          .filter((r) => r.period === p)
          .sort((a, b) => {
            if (!a.startTime) return 1;
            if (!b.startTime) return -1;
            return (a.startTime.hour * 60 + a.startTime.minute) - (b.startTime.hour * 60 + b.startTime.minute);
          }),
      })).filter((s) => s.items.length > 0),
    [todayRoutines],
  );

  const ungrouped = useMemo(
    () => todayRoutines.filter((r) => !r.period),
    [todayRoutines],
  );

  // ─── loading screen ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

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
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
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
                      onMenuOpen={handleOpenMenu}
                      onMenuClose={handleCloseMenu}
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
                      onMenuOpen={handleOpenMenu}
                      onMenuClose={handleCloseMenu}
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
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
            <HabitsScreen
              checkIns={checkIns}
              scrollPadBottom={BOTTOM_NAV_H + 80}
              onLogCheckIn={logCheckIn}
              onEditCheckIn={editCheckIn}
              onDeleteCheckIn={deleteCheckIn}
              onAddPress={() => setShowCheckInModal(true)}
            />
          </Suspense>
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
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
            <CalendarScreen
              routines={routines}
              checkIns={checkIns}
              scrollPadBottom={BOTTOM_NAV_H + 80}
              onEditRoutine={editRoutine}
              onDeleteRoutine={deleteRoutine}
              onEditCheckIn={editCheckIn}
              onDeleteCheckIn={deleteCheckIn}
            />
          </Suspense>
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
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
            <StatsScreen routines={routines} scrollPadBottom={BOTTOM_NAV_H + 80} />
          </Suspense>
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
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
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
          </Suspense>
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

      {mountedRoutineModal && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
            <SettingsScreen
              scrollPadBottom={BOTTOM_NAV_H + 80}
              onChangePassword={() => setShowChangePassword(true)}
            />
          </Suspense>
        </View>
      )}

      {/* ── Change password overlay ──────────────────── */}
      {showChangePassword && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.background, zIndex: 110 }]}>
          <Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}>
            <ChangePasswordScreen
              onSuccess={() => setShowChangePassword(false)}
              onBack={() => setShowChangePassword(false)}
            />
          </Suspense>
        </View>
      )}

      {mountedCheckInModal && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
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

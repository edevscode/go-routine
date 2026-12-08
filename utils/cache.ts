import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { Routine, RoutinePeriod, RoutineTime } from '../types/routine';
import type { CheckIn } from '../types/checkin';
import { ensureUserProfile, markProfileEnsured } from './notifications';

export interface CachedProfile {
  displayName: string;
  avatarUrl: string | null;
  tagline: string;
  memberSince: string | null;
}

export interface HomeDataSnapshot {
  routines: Routine[];
  checkIns: CheckIn[];
  profile: CachedProfile;
  fetchedAt: number;
  savedDate: string;
}

interface StoredHomeCache {
  version: number;
  savedAt: number;
  savedDate: string;
  stale: boolean;
  routines: Array<Omit<Routine, 'createdAt'> & { createdAt: string }>;
  checkIns: Array<Omit<CheckIn, 'createdAt'> & { createdAt: string }>;
  profile: CachedProfile;
}

const CACHE_VERSION = 2;
export const CACHE_STALE_TTL_MS = 5 * 60 * 1000;            // 5 min: revalidate in background
const CACHE_HARD_EXPIRE_MS      = 30 * 24 * 60 * 60 * 1000; // 30 days: always paint instantly, revalidate silently

// In-memory hot cache + in-flight request deduplication + debounced disk writes
const memoryCache = new Map<string, { snapshot: HomeDataSnapshot; stale: boolean }>();
const inFlightFetches = new Map<string, Promise<HomeDataSnapshot>>();
const DISK_WRITE_DEBOUNCE_MS = 450;
const pendingDiskTimers = new Map<string, ReturnType<typeof setTimeout>>();

function persistSnapshotNow(userId: string): void {
  const mem = memoryCache.get(userId);
  if (!mem) return;
  const payload: StoredHomeCache = {
    version: CACHE_VERSION,
    savedAt: mem.snapshot.fetchedAt,
    savedDate: mem.snapshot.savedDate,
    stale: mem.stale,
    routines: mem.snapshot.routines.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    checkIns: mem.snapshot.checkIns.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    profile: mem.snapshot.profile,
  };
  AsyncStorage.setItem(cacheKey(userId), JSON.stringify(payload)).catch(() => {});
}

/** Flushes any debounced disk cache writes immediately (e.g. before app goes to background). */
export function flushHomeCache(userId?: string): void {
  if (userId) {
    const timer = pendingDiskTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      pendingDiskTimers.delete(userId);
      persistSnapshotNow(userId);
    }
    return;
  }
  for (const [uid, timer] of pendingDiskTimers.entries()) {
    clearTimeout(timer);
    pendingDiskTimers.delete(uid);
    persistSnapshotNow(uid);
  }
}

function cacheKey(userId: string): string {
  return `@go_routine_home_cache_v${CACHE_VERSION}_${userId}`;
}

export function toLocalDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTime(timeStr: string): RoutineTime {
  const [h, m] = timeStr.split(':').map(Number);
  return { hour: h, minute: m };
}

function isMissingOptionalCol(err: { message?: string } | null): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return msg.includes('recurrence_days') || msg.includes('alarm_enabled');
}

async function fetchActiveRoutinesRows(userId: string): Promise<Array<Record<string, unknown>>> {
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
      if (base.error) throw base.error;
      return (base.data as Array<Record<string, unknown>> | null) ?? [];
    }
    if (mid.error) throw mid.error;
    return (mid.data as Array<Record<string, unknown>> | null) ?? [];
  }
  if (rRes.error) throw rRes.error;
  return (rRes.data as Array<Record<string, unknown>> | null) ?? [];
}

async function fetchActiveCheckInsRows(userId: string): Promise<Array<Record<string, unknown>>> {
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
    if (fallback.error) throw fallback.error;
    return (fallback.data as Array<Record<string, unknown>> | null) ?? [];
  }
  if (ciRes.error) throw ciRes.error;
  return (ciRes.data as Array<Record<string, unknown>> | null) ?? [];
}

/**
 * Synchronous read from the in-memory hot cache (populated during App.tsx's boot
 * disk read), allowing HomeScreen to render cached routines on frame 1 with zero spinner.
 */
export function getMemoryHomeCache(
  userId: string,
): { snapshot: HomeDataSnapshot; stale: boolean } | null {
  const mem = memoryCache.get(userId);
  if (!mem) return null;
  if (Date.now() - mem.snapshot.fetchedAt >= CACHE_HARD_EXPIRE_MS) {
    memoryCache.delete(userId);
    return null;
  }
  const today = toLocalDateStr();
  const sameDay = mem.snapshot.savedDate === today;
  const adjusted: HomeDataSnapshot = sameDay
    ? mem.snapshot
    : {
        ...mem.snapshot,
        savedDate: today,
        routines: mem.snapshot.routines.map((r) => ({
          ...r,
          completed: (r.completionHistory ?? []).includes(today),
        })),
        checkIns: mem.snapshot.checkIns.map((c) => ({ ...c, todayCount: 0 })),
      };
  return { snapshot: adjusted, stale: isCacheStale(mem.snapshot, mem.stale) };
}

export function isCacheStale(snapshot: HomeDataSnapshot, explicitlyStale = false): boolean {
  if (explicitlyStale) return true;
  if (snapshot.savedDate !== toLocalDateStr()) return true;
  return Date.now() - snapshot.fetchedAt >= CACHE_STALE_TTL_MS;
}

/**
 * Reads cached snapshot (memory first, then AsyncStorage) with date rollover adjustment
 * and hard TTL expiry. Returns both the snapshot and whether background revalidation is needed.
 */
export async function readHomeCache(
  userId: string,
): Promise<{ snapshot: HomeDataSnapshot; stale: boolean } | null> {
  const today = toLocalDateStr();
  const mem = memoryCache.get(userId);
  if (mem) {
    if (Date.now() - mem.snapshot.fetchedAt >= CACHE_HARD_EXPIRE_MS) {
      memoryCache.delete(userId);
    } else {
      const sameDay = mem.snapshot.savedDate === today;
      const adjusted: HomeDataSnapshot = sameDay
        ? mem.snapshot
        : {
            ...mem.snapshot,
            savedDate: today,
            routines: mem.snapshot.routines.map((r) => ({
              ...r,
              completed: (r.completionHistory ?? []).includes(today),
            })),
            checkIns: mem.snapshot.checkIns.map((c) => ({ ...c, todayCount: 0 })),
          };
      return { snapshot: adjusted, stale: isCacheStale(mem.snapshot, mem.stale) };
    }
  }

  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredHomeCache;
    if (
      parsed.version !== CACHE_VERSION ||
      !Array.isArray(parsed.routines) ||
      !Array.isArray(parsed.checkIns)
    ) {
      await AsyncStorage.removeItem(cacheKey(userId)).catch(() => {});
      return null;
    }

    if (Date.now() - (parsed.savedAt ?? 0) >= CACHE_HARD_EXPIRE_MS) {
      await AsyncStorage.removeItem(cacheKey(userId)).catch(() => {});
      return null;
    }

    const sameDay = parsed.savedDate === today;
    const snapshot: HomeDataSnapshot = {
      fetchedAt: parsed.savedAt,
      savedDate: today,
      routines: parsed.routines.map((r) => ({
        ...r,
        createdAt: new Date(r.createdAt),
        completed: (r.completionHistory ?? []).includes(today),
      })),
      checkIns: parsed.checkIns.map((c) => ({
        ...c,
        createdAt: new Date(c.createdAt),
        todayCount: sameDay ? c.todayCount : 0,
      })),
      profile: parsed.profile ?? {
        displayName: '',
        avatarUrl: null,
        tagline: 'Habit Builder',
        memberSince: null,
      },
    };

    const stale = Boolean(parsed.stale) || !sameDay || Date.now() - parsed.savedAt >= CACHE_STALE_TTL_MS;
    memoryCache.set(userId, { snapshot, stale });
    return { snapshot, stale };
  } catch {
    return null;
  }
}

export function writeHomeCache(
  userId: string,
  routines: Routine[],
  checkIns: CheckIn[],
  profile: CachedProfile,
  opts?: { fetchedAt?: number; stale?: boolean; immediate?: boolean },
): void {
  const now = opts?.fetchedAt ?? Date.now();
  const today = toLocalDateStr();
  const stale = opts?.stale ?? memoryCache.get(userId)?.stale ?? false;

  const snapshot: HomeDataSnapshot = {
    routines,
    checkIns,
    profile,
    fetchedAt: now,
    savedDate: today,
  };
  memoryCache.set(userId, { snapshot, stale });

  const existingTimer = pendingDiskTimers.get(userId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingDiskTimers.delete(userId);
  }

  if (opts?.immediate) {
    persistSnapshotNow(userId);
    return;
  }

  // Debounce JSON.stringify + SQLite AsyncStorage write so rapid taps stay 60fps
  const timer = setTimeout(() => {
    pendingDiskTimers.delete(userId);
    persistSnapshotNow(userId);
  }, DISK_WRITE_DEBOUNCE_MS);
  pendingDiskTimers.set(userId, timer);
}

/**
 * Soft-invalidates cache so the UI still paints instantly from the last snapshot
 * while forcing a fresh Supabase revalidation on next read/foreground/focus.
 */
export async function invalidateHomeCache(userId: string): Promise<void> {
  const existingTimer = pendingDiskTimers.get(userId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingDiskTimers.delete(userId);
  }
  const mem = memoryCache.get(userId);
  if (mem) {
    memoryCache.set(userId, { snapshot: mem.snapshot, stale: true });
    persistSnapshotNow(userId);
    return;
  }
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredHomeCache;
    parsed.stale = true;
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(parsed));
  } catch {
    // Ignore storage error
  }
}

/** Hard-clears all cached data for a user (used on logout / account switch). */
export async function clearHomeCache(userId: string): Promise<void> {
  const existingTimer = pendingDiskTimers.get(userId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingDiskTimers.delete(userId);
  }
  memoryCache.delete(userId);
  inFlightFetches.delete(userId);
  await AsyncStorage.removeItem(cacheKey(userId)).catch(() => {});
}

/**
 * Fetches fresh home data in a single parallel Supabase round-trip with automatic
 * in-flight deduplication (calling prefetchHomeData in App.tsx and fetchHomeData in
 * HomeScreen shares the exact same network request).
 */
export function fetchHomeData(
  userId: string,
  opts?: { force?: boolean },
): Promise<HomeDataSnapshot> {
  if (!opts?.force) {
    const existing = inFlightFetches.get(userId);
    if (existing) return existing;
  }

  const req = (async (): Promise<HomeDataSnapshot> => {
    const today = toLocalDateStr();
    const since90 = new Date();
    since90.setDate(since90.getDate() - 90);
    const since30 = new Date();
    since30.setDate(since30.getDate() - 30);

    const [rows, compsRes, ciRows, ciLogsRes, profRes] = await Promise.all([
      fetchActiveRoutinesRows(userId),
      supabase
        .from('routine_completions')
        .select('routine_id, completed_date')
        .eq('user_id', userId)
        .gte('completed_date', toLocalDateStr(since90)),
      fetchActiveCheckInsRows(userId),
      supabase
        .from('check_in_logs')
        .select('check_in_id, logged_date')
        .eq('user_id', userId)
        .gte('logged_date', toLocalDateStr(since30)),
      supabase
        .from('profiles')
        .select('display_name, avatar_url, tagline, member_since')
        .eq('id', userId)
        .maybeSingle(),
    ]);

    if (compsRes.error) throw compsRes.error;
    if (ciLogsRes.error) throw ciLogsRes.error;
    if (profRes.error) throw profRes.error;

    const compsByRoutine = new Map<string, string[]>();
    const completedTodaySet = new Set<string>();
    for (const c of compsRes.data ?? []) {
      const rid = c.routine_id as string;
      const dt = c.completed_date as string;
      let arr = compsByRoutine.get(rid);
      if (!arr) {
        arr = [];
        compsByRoutine.set(rid, arr);
      }
      arr.push(dt);
      if (dt === today) completedTodaySet.add(rid);
    }

    const routines: Routine[] = rows.map((r) => {
      const id = r.id as string;
      return {
        id,
        text: r.name as string,
        completed: completedTodaySet.has(id),
        createdAt: new Date(r.created_at as string),
        period: (r.period_id as RoutinePeriod | null) ?? undefined,
        startTime: r.start_time ? parseTime(r.start_time as string) : undefined,
        recurrenceDays: (r.recurrence_days as number[] | null | undefined) ?? undefined,
        alarmEnabled: r.alarm_enabled === undefined || r.alarm_enabled === null ? true : Boolean(r.alarm_enabled),
        completionHistory: compsByRoutine.get(id) ?? [],
      };
    });

    const logCounts = new Map<string, number>();
    for (const l of ciLogsRes.data ?? []) {
      const key = `${l.check_in_id as string}::${l.logged_date as string}`;
      logCounts.set(key, (logCounts.get(key) ?? 0) + 1);
    }

    const checkIns: CheckIn[] = ciRows.map((ci) => {
      const id = ci.id as string;
      const todayCount = logCounts.get(`${id}::${today}`) ?? 0;
      const target = ci.target_count as number;
      const completionHistory: string[] = [];
      logCounts.forEach((count, key) => {
        if (key.startsWith(`${id}::`) && count >= target) {
          completionHistory.push(key.split('::')[1]);
        }
      });
      return {
        id,
        name: ci.name as string,
        description: ci.description as string,
        icon: ci.icon as string,
        color: ci.color as string,
        bgColor: ci.bg_color as string,
        targetCount: target,
        xpPerLog: ci.xp_per_log as number,
        recurrenceDays: (ci.recurrence_days as number[] | null | undefined) ?? undefined,
        todayCount,
        completionHistory,
        createdAt: new Date(ci.created_at as string),
      };
    });

    const prof = profRes.data;
    const profile: CachedProfile = prof
      ? {
          displayName: (prof.display_name as string) || '',
          avatarUrl: (prof.avatar_url as string | null) ?? null,
          tagline: (prof.tagline as string) || 'Habit Builder',
          memberSince: (prof.member_since as string | null) ?? null,
        }
      : { displayName: '', avatarUrl: null, tagline: 'Habit Builder', memberSince: null };

    if (prof) {
      markProfileEnsured(userId);
    } else {
      ensureUserProfile(userId).catch(() => {});
    }

    const fetchedAt = Date.now();
    writeHomeCache(userId, routines, checkIns, profile, { fetchedAt, stale: false });

    return { routines, checkIns, profile, fetchedAt, savedDate: today };
  })().finally(() => {
    inFlightFetches.delete(userId);
  });

  inFlightFetches.set(userId, req);
  return req;
}

/**
 * Starts prefetching Supabase home data early (e.g. from App.tsx right when session resolves)
 * so HomeScreen mounts straight into an already-warm in-flight request.
 */
export function prefetchHomeData(userId: string): void {
  fetchHomeData(userId).catch(() => {});
}

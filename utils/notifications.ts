import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import type { Routine, RoutineTime } from '../types/routine';
import type { CheckIn } from '../types/checkin';
import {
  cancelAllNativeRoutineAlarms,
  cancelNativeRoutineAlarm,
  consumePendingNativeCompletions,
  isNativeAlarmAvailable,
  scheduleNativeRoutineAlarm,
  syncNativeRoutineAlarms,
} from '../modules/routine-alarm';

// Android channels (match app.json & Supabase Edge Function)
// Routine alarms on Android use the native AlarmRingingService channels; Expo's defaultChannel
// is strictly the gentle habit reminder notification channel (USAGE_NOTIFICATION, never ALARM).
export const ALARM_CHANNEL_ID = 'routine-alarm-v2';
export const HABIT_CHANNEL_ID = 'habit-reminders-v2';

// Note: Expo docs explicitly require NO ':' or '-' in category identifiers.
export const ALARM_CATEGORY_ID = 'routine_alarm_actions';
export const ACTION_MARK_DONE  = 'MARK_DONE';
export const ACTION_SNOOZE_10  = 'SNOOZE_10';
export const SNOOZE_MINUTES    = 10;

const LEGACY_CHANNELS = ['routine-alarm', 'routine-confirm', 'daily-reminder-v2', 'habit-nudge-v1'];
const HABIT_NUDGE_INTERVAL_MS = 4 * 60 * 60 * 1000; // Every 4 hours (avoids notification flooding)
const MAX_LOCAL_HABIT_NUDGE_SLOTS = 36;
const LOCAL_HABIT_NUDGES_COUNT_KEY = '@go_routine_local_habit_nudge_count';

let hasRegisteredFcmToken = false;
let localHabitNudgeCountCache: number | null = null;
const ensuredProfileUsers = new Set<string>();

export function getDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// Foreground handler: suppress OS heads-up while app is open so only our custom
// in-app NotificationBanner appears. Habit inactivity nudges stay completely silent in-app.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const type = notification.request.content.data?.type;
    return {
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: type !== 'habit_nudge',
      shouldSetBadge: false,
    };
  },
});

let setupDone = false;
let setupPromise: Promise<void> | null = null;

export async function setupNotifications(): Promise<void> {
  if (Platform.OS === 'web' || setupDone) return;
  if (setupPromise) return setupPromise;

  setupPromise = (async () => {
    try {
      if (Platform.OS === 'android') {
        // Habit Check-In Reminders: standard notification channel (USAGE_NOTIFICATION, never ALARM)
        await Notifications.setNotificationChannelAsync(HABIT_CHANNEL_ID, {
          name: 'Habit Check-In Reminders',
          description: 'Periodic notifications (every 4 hours) when you have incomplete habits and have not visited the app',
          importance: Notifications.AndroidImportance.HIGH,
          enableVibrate: true,
          vibrationPattern: [0, 180],
          enableLights: true,
          lightColor: '#5E5CE6',
          sound: 'default',
          bypassDnd: false,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          audioAttributes: {
            usage: Notifications.AndroidAudioUsage.NOTIFICATION,
            contentType: Notifications.AndroidAudioContentType.SONIFICATION,
          },
        });

        // Only register the Expo alarm channel when native full-screen AlarmRingingService is absent
        if (!isNativeAlarmAvailable()) {
          await Notifications.setNotificationChannelAsync(ALARM_CHANNEL_ID, {
            name: 'Routine Alarms',
            description: 'Alarms for your scheduled daily routines',
            importance: Notifications.AndroidImportance.MAX,
            enableVibrate: true,
            vibrationPattern: [0, 400, 200, 400, 200, 600],
            enableLights: true,
            lightColor: '#5E5CE6',
            sound: 'default',
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            bypassDnd: true,
            audioAttributes: {
              usage: Notifications.AndroidAudioUsage.ALARM,
              contentType: Notifications.AndroidAudioContentType.SONIFICATION,
            },
          });
        }

        const channelsToClean = isNativeAlarmAvailable()
          ? [...LEGACY_CHANNELS, ALARM_CHANNEL_ID]
          : LEGACY_CHANNELS;
        await Promise.all(
          channelsToClean.map((ch) =>
            Notifications.deleteNotificationChannelAsync(ch).catch(() => {}),
          ),
        );
      }

      await Notifications.setNotificationCategoryAsync(ALARM_CATEGORY_ID, [
        {
          identifier: ACTION_MARK_DONE,
          buttonTitle: '✓ Mark Done',
          options: { opensAppToForeground: true },
        },
        {
          identifier: ACTION_SNOOZE_10,
          buttonTitle: `Snooze ${SNOOZE_MINUTES}m`,
          options: { opensAppToForeground: true },
        },
      ]).catch(() => {});

      setupDone = true;
    } catch (e) {
      console.warn('[notifications] setup failed:', e);
    } finally {
      setupPromise = null;
    }
  })();

  return setupPromise;
}

export async function requestPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      finalStatus = status;
    }
    return finalStatus === 'granted';
  } catch {
    return false;
  }
}

export function formatTime(t: RoutineTime): string {
  const h = t.hour % 12 || 12;
  const m = t.minute.toString().padStart(2, '0');
  const ampm = t.hour < 12 ? 'AM' : 'PM';
  return `${h}:${m} ${ampm}`;
}

function toLocalDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toHHMM(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function toExpoWeekday(appDow: number): number {
  return ((appDow + 1) % 7) + 1;
}

function routineDailyId(routineId: string): string {
  return `routine_${routineId}_daily`;
}
function routineDowId(routineId: string, appDow: number): string {
  return `routine_${routineId}_dow_${appDow}`;
}
export function routineSnoozeId(routineId: string): string {
  return `snooze_${routineId}`;
}
function habitNudgeId(slot: number): string {
  return `habit_nudge_${slot}`;
}

function getExpoProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

export function markProfileEnsured(userId: string): void {
  ensuredProfileUsers.add(userId);
}

export async function ensureUserProfile(userId: string): Promise<void> {
  if (ensuredProfileUsers.has(userId)) return;
  try {
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: userId }, { onConflict: 'id', ignoreDuplicates: true });
    if (!error) ensuredProfileUsers.add(userId);
  } catch {
    // Ignore transient network errors
  }
}

// Silently registers Expo/FCM push token + timezone + platform + active presence in Supabase.
// Returns true if server settings (including is_app_active = true) were synced cleanly.
export async function registerPushTokenSilently(userId: string): Promise<boolean> {
  try {
    await setupNotifications();
    const granted = await requestPermissions();
    if (!granted) return false;

    await ensureUserProfile(userId);
    const timezone = getDeviceTimezone();

    if (Platform.OS === 'web' || !Device.isDevice) {
      hasRegisteredFcmToken = false;
      await syncSettingsToServer(userId, null, timezone);
      return true;
    }

    const projectId = getExpoProjectId();
    if (!projectId) {
      hasRegisteredFcmToken = false;
      await syncSettingsToServer(userId, null, timezone);
      return true;
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    hasRegisteredFcmToken = Boolean(token);
    await syncSettingsToServer(userId, token, timezone);
    return true;
  } catch (e: unknown) {
    hasRegisteredFcmToken = false;
    console.warn('[notifications] push registration failed:', e instanceof Error ? e.message : String(e));
    return false;
  }
}

async function syncSettingsToServer(
  userId: string,
  token: string | null,
  timezone: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const fullPayload: Record<string, unknown> = {
    user_id: userId,
    push_enabled: true,
    delivery_mode: 'hybrid',
    daily_reminder_enabled: false,
    timezone,
    device_platform: Platform.OS,
    is_app_active: true,
    last_app_visit_at: nowIso,
  };
  if (token) {
    fullPayload.expo_push_token = token;
    fullPayload.token_updated_at = nowIso;
  }

  const { error } = await supabase
    .from('notification_settings')
    .upsert(fullPayload, { onConflict: 'user_id' });

  if (error) {
    // Fallback if latest migration columns aren't applied yet
    const midPayload: Record<string, unknown> = {
      user_id: userId,
      push_enabled: true,
      timezone,
    };
    if (token) midPayload.expo_push_token = token;
    const { error: err2 } = await supabase
      .from('notification_settings')
      .upsert(midPayload, { onConflict: 'user_id' });
    if (err2) {
      const base: Record<string, unknown> = { user_id: userId, push_enabled: true };
      if (token) base.expo_push_token = token;
      await supabase.from('notification_settings').upsert(base, { onConflict: 'user_id' });
    }
  }
}

// Track active vs background app visits for the 4-hour habit inactivity rule
export async function markAppPresence(userId: string, active: boolean): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('notification_settings')
      .upsert(
        {
          user_id: userId,
          push_enabled: true,
          delivery_mode: 'hybrid',
          is_app_active: active,
          last_app_visit_at: nowIso,
          device_platform: Platform.OS,
          timezone: getDeviceTimezone(),
        },
        { onConflict: 'user_id' },
      );
    if (error) {
      // Graceful fallback if latest presence columns aren't migrated yet
      await supabase
        .from('notification_settings')
        .upsert(
          { user_id: userId, push_enabled: true, timezone: getDeviceTimezone() },
          { onConflict: 'user_id' },
        );
    }
  } catch {
    // Never crash on offline presence update
  }
}

export async function clearPushToken(userId: string): Promise<void> {
  hasRegisteredFcmToken = false;
  ensuredProfileUsers.delete(userId);
  await supabase
    .from('notification_settings')
    .update({ expo_push_token: null, is_app_active: false })
    .eq('user_id', userId)
    .then(() => {}, () => {});
}

// ── Routine Alarms (Android: Native Full-Screen Ringing AlarmActivity; iOS: Expo fallback) ──

export async function cancelRoutineNotifications(routineOrId: Routine | string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const id = typeof routineOrId === 'string' ? routineOrId : routineOrId.id;
    await cancelNativeRoutineAlarm(id);

    const legacyIds =
      typeof routineOrId === 'string'
        ? []
        : [
            ...(routineOrId.startNotifIds ?? []),
            ...(routineOrId.startNotifId ? [routineOrId.startNotifId] : []),
          ];

    const deterministicIds = [
      routineDailyId(id),
      routineSnoozeId(id),
      ...Array.from({ length: 7 }, (_, dow) => routineDowId(id, dow)),
    ];

    const allIds = Array.from(new Set([...deterministicIds, ...legacyIds]));
    await Promise.all(
      allIds.map((nid) => Notifications.cancelScheduledNotificationAsync(nid).catch(() => {})),
    );
  } catch {
    // Never throw out of cancellation
  }
}

export async function scheduleRoutineNotifications(
  routine: Routine,
): Promise<{ startNotifIds: string[] }> {
  if (Platform.OS === 'web') return { startNotifIds: [] };

  await cancelRoutineNotifications(routine);

  const startNotifIds: string[] = [];
  // Respect user's optional alarm checkbox
  if (!routine.startTime || routine.alarmEnabled === false) {
    return { startNotifIds };
  }

  const { hour, minute } = routine.startTime;
  const days = routine.recurrenceDays;

  // On Android, arm the native AlarmManager.setAlarmClock -> full-screen ringing AlarmActivity
  if (isNativeAlarmAvailable()) {
    const ok = await scheduleNativeRoutineAlarm(
      routine.id,
      routine.text,
      hour,
      minute,
      days,
    );
    if (ok) {
      return { startNotifIds: [`native_${routine.id}`] };
    }
  }

  // Fallback (iOS or Expo Go without native module)
  await setupNotifications();
  const everyDay = !days || days.length === 0;
  const scheduledMinute = toHHMM(hour, minute);

  const content: Notifications.NotificationContentInput = {
    title: `⏰ ${routine.text}`,
    body: 'Time for your routine! Mark it done or snooze for 10 min.',
    sound: 'default',
    priority: Notifications.AndroidNotificationPriority.MAX,
    categoryIdentifier: ALARM_CATEGORY_ID,
    data: {
      type: 'routine_alarm',
      routineId: routine.id,
      routineText: routine.text,
      scheduledMinute,
      source: 'local',
    },
  };

  try {
    if (everyDay) {
      const id = await Notifications.scheduleNotificationAsync({
        identifier: routineDailyId(routine.id),
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: ALARM_CHANNEL_ID,
        },
      });
      startNotifIds.push(id);
    } else {
      for (const appDow of days) {
        const id = await Notifications.scheduleNotificationAsync({
          identifier: routineDowId(routine.id, appDow),
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: toExpoWeekday(appDow),
            hour,
            minute,
            channelId: ALARM_CHANNEL_ID,
          },
        });
        startNotifIds.push(id);
      }
    }
  } catch (e: unknown) {
    console.warn('[notifications] schedule failed:', e instanceof Error ? e.message : String(e));
  }

  return { startNotifIds };
}

export async function snoozeRoutineAlarm(
  routineId: string,
  routineText: string,
  minutes: number = SNOOZE_MINUTES,
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await setupNotifications();
    await Notifications.cancelScheduledNotificationAsync(routineSnoozeId(routineId)).catch(() => {});

    await Notifications.scheduleNotificationAsync({
      identifier: routineSnoozeId(routineId),
      content: {
        title: `⏰ Snoozed: ${routineText}`,
        body: `${minutes} minutes are up! Ready to complete your routine?`,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        categoryIdentifier: ALARM_CATEGORY_ID,
        data: {
          type: 'routine_alarm',
          routineId,
          routineText,
          isSnooze: true,
          source: 'local',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(60, Math.round(minutes * 60)),
        channelId: ALARM_CHANNEL_ID,
      },
    });
  } catch (e) {
    console.warn('[notifications] snooze failed:', e);
  }
}

export async function dismissPresentedNotificationsForRoutine(routineId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    const matching = presented.filter(
      (n) => n.request.content.data?.routineId === routineId,
    );
    await Promise.all(
      matching.map((n) =>
        Notifications.dismissNotificationAsync(n.request.identifier).catch(() => {}),
      ),
    );
  } catch {
    // Ignore
  }
}

export async function markRoutineCompletedFromNotification(
  userId: string,
  routineId: string,
): Promise<boolean> {
  const today = toLocalDateStr();
  const { error } = await supabase
    .from('routine_completions')
    .upsert(
      { routine_id: routineId, user_id: userId, completed_date: today },
      { onConflict: 'routine_id,completed_date' },
    );

  await Notifications.cancelScheduledNotificationAsync(routineSnoozeId(routineId)).catch(() => {});
  await dismissPresentedNotificationsForRoutine(routineId);

  return !error;
}

// Syncs routines completed via the native lockscreen AlarmActivity into Supabase
export async function syncPendingNativeCompletions(userId: string): Promise<string[]> {
  const pending = await consumePendingNativeCompletions();
  if (pending.length === 0) return [];

  const syncedIds: string[] = [];
  for (const item of pending) {
    const { error } = await supabase
      .from('routine_completions')
      .upsert(
        { routine_id: item.routineId, user_id: userId, completed_date: item.date },
        { onConflict: 'routine_id,completed_date' },
      );
    if (!error) syncedIds.push(item.routineId);
  }
  return syncedIds;
}

export async function rescheduleAllRoutines(
  routines: Routine[],
): Promise<Record<string, string[]>> {
  if (Platform.OS === 'web') return {};
  const idMap: Record<string, string[]> = {};
  try {
    await setupNotifications();

    if (isNativeAlarmAvailable()) {
      // Non-destructive atomic reconciliation: keeps active snoozes & any ringing alarm intact
      const activePayloads = routines
        .filter((r) => Boolean(r.startTime) && r.alarmEnabled !== false)
        .map((r) => ({
          routineId: r.id,
          title: r.text,
          hour: r.startTime!.hour,
          minute: r.startTime!.minute,
          recurrenceDays: r.recurrenceDays ?? [],
        }));

      const ok = await syncNativeRoutineAlarms(activePayloads);
      if (ok) {
        for (const p of activePayloads) {
          idMap[p.routineId] = [`native_${p.routineId}`];
        }
        return idMap;
      }
    }

    // Fallback (iOS or Expo Go without native module)
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
    for (const r of routines) {
      if (r.startTime && r.alarmEnabled !== false) {
        const { startNotifIds } = await scheduleRoutineNotifications(r);
        idMap[r.id] = startNotifIds;
      }
    }
  } catch (e) {
    console.warn('[notifications] reschedule failed:', e);
  }
  return idMap;
}

// ── Habits 4-Hour Inactivity Reminder (Local offline fallback when FCM not active) ──

function isCheckInScheduledOnDate(ci: CheckIn, date: Date): boolean {
  if (!ci.recurrenceDays || ci.recurrenceDays.length === 0) return true;
  const appDow = (date.getDay() + 6) % 7;
  return ci.recurrenceDays.includes(appDow);
}

export async function cancelLocalHabitNudges(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (localHabitNudgeCountCache === null) {
      const saved = await AsyncStorage.getItem(LOCAL_HABIT_NUDGES_COUNT_KEY);
      localHabitNudgeCountCache = saved ? Math.min(MAX_LOCAL_HABIT_NUDGE_SLOTS, Number(saved) || 0) : 0;
    }
    // Fast path: 0 native bridge calls when no local habit nudges were scheduled (FCM active)
    if (localHabitNudgeCountCache <= 0) return;

    const countToCancel = localHabitNudgeCountCache;
    localHabitNudgeCountCache = 0;
    await AsyncStorage.removeItem(LOCAL_HABIT_NUDGES_COUNT_KEY).catch(() => {});

    await Promise.all(
      Array.from({ length: countToCancel }, (_, slot) =>
        Notifications.cancelScheduledNotificationAsync(habitNudgeId(slot)).catch(() => {}),
      ),
    );
  } catch {
    // Ignore
  }
}

// Called when the app moves to background/inactive:
// - If FCM push token is registered, Supabase pg_cron drives the exact 4-hour inactivity
//   rule across today AND every subsequent day with zero duplicates.
// - If no FCM token is registered (e.g., offline / simulator), schedules local 4-hour
//   triggers from +4h until end of today AND throughout tomorrow (8 AM, 12 PM, 4 PM, 8 PM).
export async function scheduleLocalHabitNudgesOnBackground(checkIns: CheckIn[]): Promise<void> {
  if (Platform.OS === 'web') return;
  await cancelLocalHabitNudges();

  if (checkIns.length === 0) return;
  if (hasRegisteredFcmToken) return;

  await setupNotifications();

  const now = new Date();
  const todayIncomplete = checkIns.filter(
    (ci) => isCheckInScheduledOnDate(ci, now) && ci.todayCount < ci.targetCount,
  );

  let slot = 0;

  // Schedule every 4 hours for the rest of today (+4h, +8h, ... up to 23:59 today)
  if (todayIncomplete.length > 0) {
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    const next = new Date(now.getTime() + HABIT_NUDGE_INTERVAL_MS);
    while (next <= endOfToday && slot < MAX_LOCAL_HABIT_NUDGE_SLOTS) {
      const rem = todayIncomplete.length;
      const body =
        rem === 1
          ? `You haven't visited Go Routine in 4 hours — "${todayIncomplete[0].name}" is still waiting today!`
          : `You haven't visited Go Routine in 4 hours — ${rem} habits still waiting today!`;

      await Notifications.scheduleNotificationAsync({
        identifier: habitNudgeId(slot++),
        content: {
          title: '🔥 Habit Check-In Reminder',
          body,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: { type: 'habit_nudge', remainingHabits: rem, source: 'local' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(next.getTime()),
          channelId: HABIT_CHANNEL_ID,
        },
      }).catch(() => {});

      next.setTime(next.getTime() + HABIT_NUDGE_INTERVAL_MS);
    }
  }

  // Also roll over into tomorrow (every 4 hours: 8 AM, 12 PM, 4 PM, 8 PM)
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowHabits = checkIns.filter((ci) => isCheckInScheduledOnDate(ci, tomorrow));
  if (tomorrowHabits.length > 0) {
    const rem = tomorrowHabits.length;
    const body =
      rem === 1
        ? `New day! "${tomorrowHabits[0].name}" is waiting for your check-in.`
        : `New day! You have ${rem} habits waiting for your check-in.`;

    for (let h = 8; h <= 20 && slot < MAX_LOCAL_HABIT_NUDGE_SLOTS; h += 4) {
      const dt = new Date(tomorrow);
      dt.setHours(h, 0, 0, 0);
      if (dt.getTime() <= now.getTime() + HABIT_NUDGE_INTERVAL_MS) continue;

      await Notifications.scheduleNotificationAsync({
        identifier: habitNudgeId(slot++),
        content: {
          title: '🔥 Habit Check-In Reminder',
          body,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: { type: 'habit_nudge', remainingHabits: rem, source: 'local' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: dt,
          channelId: HABIT_CHANNEL_ID,
        },
      }).catch(() => {});
    }
  }

  if (slot > 0) {
    localHabitNudgeCountCache = slot;
    await AsyncStorage.setItem(LOCAL_HABIT_NUDGES_COUNT_KEY, String(slot)).catch(() => {});
  }
}

export async function cancelAllNotificationsOnLogout(): Promise<void> {
  if (Platform.OS === 'web') return;
  localHabitNudgeCountCache = 0;
  await AsyncStorage.removeItem(LOCAL_HABIT_NUDGES_COUNT_KEY).catch(() => {});
  await cancelAllNativeRoutineAlarms();
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  await Notifications.dismissAllNotificationsAsync().catch(() => {});
}

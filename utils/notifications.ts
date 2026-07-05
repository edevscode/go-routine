import * as Notifications from 'expo-notifications';
import { Alert, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Routine, RoutineTime } from '../types/routine';

const BATTERY_ASKED_KEY = '@goroutine_battery_asked';

// Opens the system dialog that lets the user exempt this app from battery
// optimization — required on Android for alarms to fire when the app is closed.
export async function openBatteryOptimizationSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Linking.openURL(
      'android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS?package=com.goroutine.app',
    );
  } catch {
    // Fallback: open general app settings
    Linking.openSettings().catch(() => {});
  }
}

// Show the battery optimization prompt once (tracks via AsyncStorage).
export async function promptBatteryOptimizationIfNeeded(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const asked = await AsyncStorage.getItem(BATTERY_ASKED_KEY).catch(() => null);
  if (asked) return;
  await AsyncStorage.setItem(BATTERY_ASKED_KEY, '1').catch(() => {});
  Alert.alert(
    'Keep Alarms Running',
    'To receive Go Routine alarms even when the app is closed, please disable battery optimization for this app on the next screen.',
    [
      { text: 'Not Now', style: 'cancel' },
      { text: 'Fix Now', onPress: openBatteryOptimizationSettings },
    ],
  );
}

// Register the handler synchronously at module load — before any notification
// can arrive, so nothing is ever silently dropped.
//
// shouldShowAlert: false — when the app is in the foreground we show our own
// custom in-app banner (NotificationBanner) instead of the system heads-up,
// which prevents a double-banner. When the app is in the background the system
// always shows its own heads-up regardless of this flag.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: false,
    shouldShowList: true,
  }),
});

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    for (const id of ['routine-alarm', 'routine-confirm']) {
      await Notifications.deleteNotificationChannelAsync(id).catch(() => {});
    }

    await Notifications.setNotificationChannelAsync('routine-alarm', {
      name: 'Routine Alarm',
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 600, 300, 600, 300, 600],
      lightColor: '#5E5CE6',
      bypassDnd: true,
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: true,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
    });

    await Notifications.setNotificationChannelAsync('routine-confirm', {
      name: 'Routine Confirmation',
      importance: Notifications.AndroidImportance.DEFAULT,
      enableVibrate: true,
      vibrationPattern: [0, 150],
    });
  }
}

export async function requestPermissions(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export function formatTime(t: RoutineTime): string {
  const h = t.hour % 12 || 12;
  const m = t.minute.toString().padStart(2, '0');
  const ampm = t.hour < 12 ? 'AM' : 'PM';
  return `${h}:${m} ${ampm}`;
}

// Convert app day encoding (Mon=0 … Sun=6) to Expo WEEKLY weekday (Sun=1 … Sat=7)
function toExpoWeekday(d: number): number {
  return (d + 2) % 7 || 7;
}

function promptExactAlarmPermission() {
  Alert.alert(
    'Allow Exact Alarms',
    'To make your routine alarms fire at the exact scheduled time, please enable "Alarms & Reminders" for Go Routine in your device settings.',
    [
      { text: 'Not Now', style: 'cancel' },
      {
        text: 'Open Settings',
        onPress: () => {
          if (Platform.OS === 'android') {
            Linking.openSettings().catch(() => {});
          }
        },
      },
    ],
  );
}

export async function scheduleRoutineNotifications(
  routine: Routine,
  opts: { silent?: boolean } = {},
): Promise<{ startNotifIds: string[] }> {
  const startNotifIds: string[] = [];
  if (!routine.startTime) return { startNotifIds };

  const { hour, minute } = routine.startTime;
  const days = routine.recurrenceDays;
  const everyDay = !days || days.length === 0;

  try {
    if (everyDay) {
      const id = await Notifications.scheduleNotificationAsync({
        content: { title: '⏰ Time to start!', body: routine.text, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: 'routine-alarm',
        },
      });
      startNotifIds.push(id);
    } else {
      for (const d of days) {
        const id = await Notifications.scheduleNotificationAsync({
          content: { title: '⏰ Time to start!', body: routine.text, sound: true },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: toExpoWeekday(d),
            hour,
            minute,
            channelId: 'routine-alarm',
          },
        });
        startNotifIds.push(id);
      }
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[notifications] schedule failed:', msg);
    // Android 12+: exact alarm permission not granted — tell the user
    if (Platform.OS === 'android' && msg.toLowerCase().includes('exact')) {
      promptExactAlarmPermission();
    }
  }

  if (!opts.silent && routine.startTime) {
    const dayLabel = everyDay ? 'every day' : `${days!.length} day${days!.length > 1 ? 's' : ''} a week`;
    Notifications.scheduleNotificationAsync({
      content: {
        title: '✅ Alarm set!',
        body: `"${routine.text}" will ring at ${formatTime(routine.startTime)}, ${dayLabel}`,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        channelId: 'routine-confirm',
      },
    }).catch(() => {});
  }

  return { startNotifIds };
}

export async function cancelRoutineNotifications(routine: Routine) {
  const ids = [
    ...(routine.startNotifIds ?? []),
    ...(routine.startNotifId ? [routine.startNotifId] : []),
  ];
  await Promise.all(
    ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {}))
  );
}

// Called on app start: cancel everything and re-schedule all active routines.
// Pass the routines array directly — do NOT read from a React ref here, because
// state may not have been committed to the ref yet when this is called.
export async function rescheduleAllRoutines(routines: Routine[]): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  for (const r of routines) {
    if (r.startTime) {
      await scheduleRoutineNotifications(r, { silent: true });
    }
  }
}

import * as Notifications from 'expo-notifications';
import { Alert, Linking, Platform } from 'react-native';
import type { Routine, RoutineTime } from '../types/routine';
import type { CheckIn } from '../types/checkin';

// Register notification handler so notifications always fire system banners, sounds, and badges whether the app is open, in background, or closed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('routine-alarm', {
      name: 'Routine Reminders',
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#5E5CE6',
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });

    await Notifications.setNotificationChannelAsync('routine-confirm', {
      name: 'Routine Confirmation',
      importance: Notifications.AndroidImportance.DEFAULT,
      enableVibrate: false,
    });
  }
}

// Guarantee channel creation at module import time
setupNotifications().catch(() => {});

export async function requestPermissions(): Promise<boolean> {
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
}

export function formatTime(t: RoutineTime): string {
  const h = t.hour % 12 || 12;
  const m = t.minute.toString().padStart(2, '0');
  const ampm = t.hour < 12 ? 'AM' : 'PM';
  return `${h}:${m} ${ampm}`;
}

export function getNextTriggerDate(
  hour: number,
  minute: number,
  recurrenceDays?: number[],
): Date {
  const now = new Date();
  const target = new Date();
  target.setHours(hour, minute, 0, 0);

  const everyDay = !recurrenceDays || recurrenceDays.length === 0;

  if (everyDay) {
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return target;
  }

  // App DOW: 0=Mon, 1=Tue, 2=Wed, 3=Thu, 4=Fri, 5=Sat, 6=Sun
  const currentAppDow = (now.getDay() + 6) % 7;

  if (recurrenceDays.includes(currentAppDow) && target.getTime() > now.getTime()) {
    return target;
  }

  for (let i = 1; i <= 7; i++) {
    const nextDate = new Date(now);
    nextDate.setDate(now.getDate() + i);
    const nextAppDow = (nextDate.getDay() + 6) % 7;
    if (recurrenceDays.includes(nextAppDow)) {
      nextDate.setHours(hour, minute, 0, 0);
      return nextDate;
    }
  }

  return target;
}

function promptExactAlarmPermission() {
  Alert.alert(
    'Allow Scheduled Reminders',
    'To make your routine reminders pop at the exact scheduled time, please enable "Alarms & Reminders" for Go Routine in your device settings.',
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
  await setupNotifications();
  const startNotifIds: string[] = [];
  if (!routine.startTime) return { startNotifIds };

  const { hour, minute } = routine.startTime;
  const days = routine.recurrenceDays;
  const everyDay = !days || days.length === 0;

  const targetDate = getNextTriggerDate(hour, minute, days);

  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `🔔 Reminder: ${routine.text}`,
        body: `Time for your routine! Tap to mark it complete so you stay on track today.`,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { routineId: routine.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: targetDate,
        channelId: 'routine-alarm',
      },
    });
    startNotifIds.push(id);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[notifications] schedule failed:', msg);
    if (Platform.OS === 'android' && msg.toLowerCase().includes('exact')) {
      promptExactAlarmPermission();
    }
  }

  if (!opts.silent && routine.startTime) {
    const dayLabel = everyDay ? 'every day' : `${days!.length} day${days!.length > 1 ? 's' : ''} a week`;
    Notifications.scheduleNotificationAsync({
      content: {
        title: '✅ Reminder set!',
        body: `"${routine.text}" reminder scheduled for ${formatTime(routine.startTime)}, ${dayLabel}`,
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

export async function rescheduleAllRoutines(routines: Routine[], checkIns: CheckIn[] = []): Promise<void> {
  await setupNotifications();
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  for (const r of routines) {
    if (r.startTime) {
      await scheduleRoutineNotifications(r, { silent: true });
    }
  }
  for (const c of checkIns) {
    if (c.reminderTime) {
      const pseudoRoutine: Routine = {
        id: c.id,
        text: `${c.name}${c.description ? ` (${c.description})` : ''}`,
        completed: false,
        createdAt: c.createdAt,
        startTime: c.reminderTime,
        recurrenceDays: c.recurrenceDays,
      };
      await scheduleRoutineNotifications(pseudoRoutine, { silent: true });
    }
  }
}

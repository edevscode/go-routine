import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Routine, RoutineTime } from '../types/routine';

export async function setupNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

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
      // One DAILY trigger — fires at the same time every day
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
      // One WEEKLY trigger per selected day so only the right days fire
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
  } catch (e) {
    console.warn('[notifications] schedule failed:', e);
  }

  // Confirmation toast — only when the user just created/updated a routine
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
// This self-heals after restarts when IDs were lost, and keeps recurrence in sync.
export async function rescheduleAllRoutines(routines: Routine[]): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  for (const r of routines) {
    if (r.startTime) {
      await scheduleRoutineNotifications(r, { silent: true });
    }
  }
}

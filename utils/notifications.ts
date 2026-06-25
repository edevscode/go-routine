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
    // Delete stale channels so Android picks up new vibration settings
    // (Android ignores property changes on existing channels)
    for (const id of ['routine-start', 'routine-alarm', 'routine-confirm']) {
      await Notifications.deleteNotificationChannelAsync(id).catch(() => {});
    }

    await Notifications.setNotificationChannelAsync('routine-start', {
      name: 'Routine Start',
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#6C63FF',
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync('routine-alarm', {
      name: 'Routine Alarm — Incomplete',
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 1000, 500, 1000, 500, 1000],
      lightColor: '#EF4444',
      bypassDnd: true,
      sound: 'default',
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

export async function scheduleRoutineNotifications(
  routine: Routine,
): Promise<{ startNotifId?: string; endNotifId?: string }> {
  let startNotifId: string | undefined;
  let endNotifId: string | undefined;

  if (routine.startTime) {
    try {
      startNotifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: '⏰ Routine starting now!',
          body: routine.text,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: routine.startTime.hour,
          minute: routine.startTime.minute,
          channelId: 'routine-start',
        },
      });
    } catch {}
  }

  if (routine.endTime) {
    try {
      endNotifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: '🔔 Routine not completed!',
          body: `You haven't finished: ${routine.text}`,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: routine.endTime.hour,
          minute: routine.endTime.minute,
          channelId: 'routine-alarm',
        },
      });
    } catch {}
  }

  // Fire a 5-second confirmation so the user knows notifications are working
  if (routine.startTime || routine.endTime) {
    const startLabel = routine.startTime ? formatTime(routine.startTime) : null;
    const endLabel = routine.endTime ? formatTime(routine.endTime) : null;
    const timeStr = [startLabel, endLabel].filter(Boolean).join(' → ');
    Notifications.scheduleNotificationAsync({
      content: {
        title: '✅ Reminder set!',
        body: `"${routine.text}" — ${timeStr}`,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        channelId: 'routine-confirm',
      },
    }).catch(() => {});
  }

  return { startNotifId, endNotifId };
}

export async function cancelRoutineNotifications(routine: Routine) {
  if (routine.startNotifId) {
    await Notifications.cancelScheduledNotificationAsync(routine.startNotifId).catch(() => {});
  }
  if (routine.endNotifId) {
    await Notifications.cancelScheduledNotificationAsync(routine.endNotifId).catch(() => {});
  }
}

export async function cancelEndNotification(routine: Routine) {
  if (routine.endNotifId) {
    await Notifications.cancelScheduledNotificationAsync(routine.endNotifId).catch(() => {});
  }
}

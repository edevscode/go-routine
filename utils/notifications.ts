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
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });

    await Notifications.setNotificationChannelAsync('routine-alarm', {
      name: 'Routine Alarm — Incomplete',
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 800, 400, 800, 400, 800, 400, 800],
      lightColor: '#EF4444',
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

function offsetTime(t: RoutineTime, minutes: number): RoutineTime {
  const total = t.hour * 60 + t.minute + minutes;
  return { hour: Math.floor(total / 60) % 24, minute: total % 60 };
}

export async function scheduleRoutineNotifications(
  routine: Routine,
): Promise<{ startNotifId?: string; endNotifIds?: string[] }> {
  let startNotifId: string | undefined;
  const endNotifIds: string[] = [];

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

  // Schedule 5 daily end alarms 1 minute apart so it keeps ringing
  if (routine.endTime) {
    for (let i = 0; i < 5; i++) {
      try {
        const t = offsetTime(routine.endTime, i);
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: i === 0 ? '🔔 Routine not completed!' : '🚨 Still not done!',
            body: i === 0
              ? `Time's up: ${routine.text}`
              : `Reminder ${i + 1}/5: ${routine.text}`,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: t.hour,
            minute: t.minute,
            channelId: 'routine-alarm',
          },
        });
        endNotifIds.push(id);
      } catch {}
    }
  }

  // 5-second confirmation so the user knows it's set up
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

  return { startNotifId, endNotifIds: endNotifIds.length > 0 ? endNotifIds : undefined };
}

export async function cancelRoutineNotifications(routine: Routine) {
  if (routine.startNotifId) {
    await Notifications.cancelScheduledNotificationAsync(routine.startNotifId).catch(() => {});
  }
  for (const id of routine.endNotifIds ?? []) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
}

export async function cancelEndNotifications(routine: Routine) {
  for (const id of routine.endNotifIds ?? []) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
}

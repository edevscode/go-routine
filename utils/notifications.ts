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

    // Main alarm channel — fires when routine starts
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

    // Confirmation channel — fires 5s after adding a routine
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
): Promise<{ startNotifId?: string }> {
  let startNotifId: string | undefined;

  if (routine.startTime) {
    try {
      startNotifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: '⏰ Time to start!',
          body: routine.text,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: routine.startTime.hour,
          minute: routine.startTime.minute,
          channelId: 'routine-alarm',
        },
      });
    } catch {}

    // 5-second confirmation so the user knows it's set up
    Notifications.scheduleNotificationAsync({
      content: {
        title: '✅ Alarm set!',
        body: `"${routine.text}" will ring daily at ${formatTime(routine.startTime)}`,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        channelId: 'routine-confirm',
      },
    }).catch(() => {});
  }

  return { startNotifId };
}

export async function cancelRoutineNotifications(routine: Routine) {
  if (routine.startNotifId) {
    await Notifications.cancelScheduledNotificationAsync(routine.startNotifId).catch(() => {});
  }
}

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
    await Notifications.setNotificationChannelAsync('routine-start', {
      name: 'Routine Start',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#6C63FF',
    });
    await Notifications.setNotificationChannelAsync('routine-alarm', {
      name: 'Routine Alarm',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 1000, 500, 1000, 500, 1000],
      lightColor: '#EF4444',
      bypassDnd: true,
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

async function scheduleDaily(
  time: RoutineTime,
  title: string,
  body: string,
  channelId: string,
): Promise<string | null> {
  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        ...(Platform.OS === 'android' ? { android: { channelId, priority: channelId === 'routine-alarm' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH } } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
        hour: time.hour,
        minute: time.minute,
        repeats: true,
      } as any,
    });
  } catch {
    return null;
  }
}

export async function scheduleRoutineNotifications(
  routine: Routine,
): Promise<{ startNotifId?: string; endNotifId?: string }> {
  let startNotifId: string | undefined;
  let endNotifId: string | undefined;

  if (routine.startTime) {
    const id = await scheduleDaily(
      routine.startTime,
      '⏰ Routine starting now!',
      routine.text,
      'routine-start',
    );
    if (id) startNotifId = id;
  }

  if (routine.endTime) {
    const id = await scheduleDaily(
      routine.endTime,
      '🔔 Routine not completed!',
      `You haven't finished: ${routine.text}`,
      'routine-alarm',
    );
    if (id) endNotifId = id;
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

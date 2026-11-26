import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface PendingAlarmCompletion {
  routineId: string;
  date: string;
}

export interface NativeAlarmPayload {
  routineId: string;
  title: string;
  hour: number;
  minute: number;
  recurrenceDays: number[];
}

interface RoutineAlarmNativeModule {
  scheduleAlarm(
    routineId: string,
    title: string,
    hour: number,
    minute: number,
    recurrenceDays: number[],
  ): Promise<boolean>;
  syncAlarmsJson(alarmsJson: string): Promise<boolean>;
  cancelAlarm(routineId: string): Promise<void>;
  cancelAllAlarms(): Promise<void>;
  stopActiveAlarm(): Promise<void>;
  getPendingCompletions(): Promise<PendingAlarmCompletion[]>;
  clearPendingCompletions(): Promise<void>;
}

const NativeRoutineAlarm =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<RoutineAlarmNativeModule>('RoutineAlarm')
    : null;

export function isNativeAlarmAvailable(): boolean {
  return NativeRoutineAlarm !== null;
}

export async function scheduleNativeRoutineAlarm(
  routineId: string,
  title: string,
  hour: number,
  minute: number,
  recurrenceDays?: number[],
): Promise<boolean> {
  if (!NativeRoutineAlarm) return false;
  try {
    return await NativeRoutineAlarm.scheduleAlarm(
      routineId,
      title,
      hour,
      minute,
      recurrenceDays ?? [],
    );
  } catch (e) {
    console.warn('[RoutineAlarm] scheduleAlarm failed:', e);
    return false;
  }
}

export async function syncNativeRoutineAlarms(alarms: NativeAlarmPayload[]): Promise<boolean> {
  if (!NativeRoutineAlarm) return false;
  try {
    return await NativeRoutineAlarm.syncAlarmsJson(JSON.stringify(alarms));
  } catch (e) {
    console.warn('[RoutineAlarm] syncAlarmsJson failed:', e);
    return false;
  }
}

export async function cancelNativeRoutineAlarm(routineId: string): Promise<void> {
  if (!NativeRoutineAlarm) return;
  try {
    await NativeRoutineAlarm.cancelAlarm(routineId);
  } catch (e) {
    console.warn('[RoutineAlarm] cancelAlarm failed:', e);
  }
}

export async function cancelAllNativeRoutineAlarms(): Promise<void> {
  if (!NativeRoutineAlarm) return;
  try {
    await NativeRoutineAlarm.cancelAllAlarms();
  } catch (e) {
    console.warn('[RoutineAlarm] cancelAllAlarms failed:', e);
  }
}

export async function stopNativeActiveAlarm(): Promise<void> {
  if (!NativeRoutineAlarm) return;
  try {
    await NativeRoutineAlarm.stopActiveAlarm();
  } catch {
    // Ignore
  }
}

export async function consumePendingNativeCompletions(): Promise<PendingAlarmCompletion[]> {
  if (!NativeRoutineAlarm) return [];
  try {
    const items = await NativeRoutineAlarm.getPendingCompletions();
    if (items && items.length > 0) {
      await NativeRoutineAlarm.clearPendingCompletions();
      return items;
    }
  } catch (e) {
    console.warn('[RoutineAlarm] getPendingCompletions failed:', e);
  }
  return [];
}

export type RoutinePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface RoutineTime {
  hour: number;   // 0–23
  minute: number; // 0–59
}

export interface PeriodConfig {
  key: RoutinePeriod;
  label: string;
  icon: string;
  color: string;
  bg: string;
  defaultStart: RoutineTime;
  defaultEnd: RoutineTime;
}

export const PERIODS: PeriodConfig[] = [
  { key: 'morning',   label: 'Morning',   icon: 'sunny-outline',        color: '#F59E0B', bg: '#FEF3C7', defaultStart: { hour: 6,  minute: 0 }, defaultEnd: { hour: 12, minute: 0 } },
  { key: 'afternoon', label: 'Afternoon', icon: 'partly-sunny-outline', color: '#10B981', bg: '#D1FAE5', defaultStart: { hour: 12, minute: 0 }, defaultEnd: { hour: 18, minute: 0 } },
  { key: 'evening',   label: 'Evening',   icon: 'moon-outline',         color: '#8B5CF6', bg: '#EDE9FE', defaultStart: { hour: 18, minute: 0 }, defaultEnd: { hour: 22, minute: 0 } },
  { key: 'night',     label: 'Night',     icon: 'cloudy-night-outline', color: '#3B82F6', bg: '#DBEAFE', defaultStart: { hour: 22, minute: 0 }, defaultEnd: { hour: 6,  minute: 0 } },
];

export interface Routine {
  id: string;
  text: string;
  completed: boolean;
  createdAt: Date;
  period?: RoutinePeriod;
  startTime?: RoutineTime;
  startNotifId?: string;         // legacy single-ID (kept for cancellation of old entries)
  startNotifIds?: string[];      // current: one ID per scheduled day
  completionHistory?: string[]; // "YYYY-MM-DD" dates when completed
  recurrenceDays?: number[];    // 0=Mon…6=Sun; undefined/empty = every day
  alarmEnabled?: boolean;       // default true; false = schedule only, no ringing alarm
}

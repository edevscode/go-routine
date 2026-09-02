import type { RoutineTime } from './routine';

export interface CheckIn {
  id: string;
  name: string;
  description: string;   // unit label shown under progress, e.g. "glasses" or "min daily"
  icon: string;          // Ionicons name
  color: string;
  bgColor: string;
  targetCount: number;
  xpPerLog: number;
  todayCount: number;         // derived: how many times logged today
  completionHistory: string[]; // derived: dates where daily count >= targetCount
  createdAt: Date;
  recurrenceDays?: number[];  // 0=Mon…6=Sun; undefined/empty = every day
  reminderTime?: RoutineTime;
  startNotifIds?: string[];
}

export const CHECKIN_PRESETS = [
  { icon: 'water-outline',   color: '#3B82F6', bgColor: '#DBEAFE', label: 'Water'   },
  { icon: 'body-outline',    color: '#8B5CF6', bgColor: '#EDE9FE', label: 'Body'    },
  { icon: 'flame-outline',   color: '#F59E0B', bgColor: '#FEF3C7', label: 'Energy'  },
  { icon: 'heart-outline',   color: '#EF4444', bgColor: '#FEE2E2', label: 'Health'  },
  { icon: 'book-outline',    color: '#10B981', bgColor: '#D1FAE5', label: 'Mind'    },
  { icon: 'barbell-outline', color: '#EC4899', bgColor: '#FCE7F3', label: 'Fitness' },
] as const;

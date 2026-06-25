export type RoutinePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface PeriodConfig {
  key: RoutinePeriod;
  label: string;
  icon: string;
  time: string;
  color: string;
  bg: string;
}

export const PERIODS: PeriodConfig[] = [
  { key: 'morning',   label: 'Morning',   icon: 'sunny-outline',         time: '6–12am',  color: '#F59E0B', bg: '#FEF3C7' },
  { key: 'afternoon', label: 'Afternoon', icon: 'partly-sunny-outline',  time: '12–6pm',  color: '#10B981', bg: '#D1FAE5' },
  { key: 'evening',   label: 'Evening',   icon: 'moon-outline',          time: '6–10pm',  color: '#8B5CF6', bg: '#EDE9FE' },
  { key: 'night',     label: 'Night',     icon: 'cloudy-night-outline',  time: '10pm–6am',color: '#3B82F6', bg: '#DBEAFE' },
];

export interface Routine {
  id: string;
  text: string;
  completed: boolean;
  createdAt: Date;
  period?: RoutinePeriod;
}

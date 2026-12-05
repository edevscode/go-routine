// Supabase Edge Function: send-routine-reminders
// Dispatches:
//   1. High-priority Routine Alarm FCM pushes for ALL platforms (on Android,
//      RoutineAlarmMessagingService intercepts `routine_alarm` to wake aggressive OEMs
//      like Tecno HiOS & launch the full-screen ringing AlarmActivity, deduped against local AlarmManager)
//   2. 4-Hour Habit Inactivity FCM pushes (when user has incomplete habits & hasn't visited app for >= 4 hours)
//
// Invoked every minute via pg_cron + pg_net with Vault secret header `x-cron-secret`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const ALARM_CHANNEL_ID = 'routine-alarm-v2';
const HABIT_CHANNEL_ID = 'habit-reminders-v2';
const ALARM_CATEGORY_ID = 'routine_alarm_actions';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

interface ExpoPushMessage {
  to: string;
  title?: string;
  body?: string;
  sound?: 'default' | null;
  priority?: 'default' | 'normal' | 'high';
  channelId?: string;
  categoryId?: string;
  ttl?: number;
  data?: Record<string, unknown>;
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

interface DueRoutineRow {
  user_id: string;
  expo_push_token: string;
  device_platform?: string | null;
  routine_id: string;
  routine_name: string;
  local_date: string;
  local_minute: string;
}

interface DueHabitNudgeRow {
  user_id: string;
  expo_push_token: string;
  remaining_habits: number;
  sample_habit_name: string | null;
}

async function sendExpoPushBatch(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
  if (messages.length === 0) return [];

  const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  if (expoAccessToken) {
    headers['Authorization'] = `Bearer ${expoAccessToken}`;
  }

  const allTickets: ExpoPushTicket[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(`Expo Push API HTTP ${res.status}: ${JSON.stringify(json)}`);
    }
    if (Array.isArray(json.data)) {
      allTickets.push(...json.data);
    }
  }
  return allTickets;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const cronSecret = Deno.env.get('CRON_SECRET');

  const reqCronSecret = req.headers.get('x-cron-secret');
  const authHeader = req.headers.get('Authorization');
  const isServiceAuth = authHeader === `Bearer ${serviceRoleKey}`;
  const isCronAuth = Boolean(cronSecret && reqCronSecret === cronSecret);

  if (!isServiceAuth && !isCronAuth) {
    return jsonResponse({ error: 'Unauthorized cron invocation' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const [routineRes, habitRes] = await Promise.all([
      admin.rpc('get_due_routine_pushes'),
      admin.rpc('get_due_habit_nudges'),
    ]);

    if (routineRes.error) throw routineRes.error;
    // Allow graceful transition if get_due_habit_nudges hasn't been migrated yet
    const dueRoutines = (routineRes.data ?? []) as DueRoutineRow[];
    const dueHabits = habitRes.error ? [] : ((habitRes.data ?? []) as DueHabitNudgeRow[]);

    const messages: ExpoPushMessage[] = [];
    const meta: Array<
      | { kind: 'routine'; row: DueRoutineRow }
      | { kind: 'habit'; row: DueHabitNudgeRow }
    > = [];

    for (const row of dueRoutines) {
      const isAndroid = (row.device_platform ?? 'android').toLowerCase() === 'android';
      const alarmData = {
        type: 'routine_alarm',
        routineId: row.routine_id,
        routineText: row.routine_name,
        scheduledMinute: row.local_minute,
        localDate: row.local_date,
        isSnooze: false,
        source: 'fcm',
      };

      if (isAndroid) {
        // CRITICAL: Omit title/body/sound/channelId so Expo sends a PURE DATA-ONLY high-priority
        // FCM v1 message! Otherwise Android System Tray intercepts it as a plain 1-second
        // notification and NEVER invokes RoutineAlarmMessagingService.onMessageReceived().
        messages.push({
          to: row.expo_push_token,
          priority: 'high',
          ttl: 900,
          data: alarmData,
        });
      } else {
        messages.push({
          to: row.expo_push_token,
          title: `⏰ ${row.routine_name}`,
          body: 'Time for your routine! Mark it done or snooze for 10 min.',
          sound: 'default',
          priority: 'high',
          channelId: ALARM_CHANNEL_ID,
          categoryId: ALARM_CATEGORY_ID,
          ttl: 900,
          data: alarmData,
        });
      }
      meta.push({ kind: 'routine', row });
    }

    for (const row of dueHabits) {
      const rem = Number(row.remaining_habits ?? 1);
      const sample = row.sample_habit_name;
      const bodyText =
        rem === 1 && sample
          ? `You haven't visited Go Routine in 4 hours — "${sample}" is still waiting today!`
          : `You haven't visited Go Routine in 4 hours — ${rem} habits still waiting today!`;

      messages.push({
        to: row.expo_push_token,
        title: '🔥 Habit Check-In Reminder',
        body: bodyText,
        sound: 'default',
        priority: 'high',
        channelId: HABIT_CHANNEL_ID,
        ttl: 14100,
        data: {
          type: 'habit_nudge',
          remainingHabits: rem,
          source: 'fcm',
        },
      });
      meta.push({ kind: 'habit', row });
    }

    if (messages.length === 0) {
      return jsonResponse({ ok: true, sentRoutines: 0, sentHabitNudges: 0 });
    }

    const tickets = await sendExpoPushBatch(messages);

    const routineLogs: Array<{ routine_id: string; sent_date: string; sent_minute: string }> = [];
    const nudgedUserIds = new Set<string>();
    const deadTokenUsers = new Set<string>();

    tickets.forEach((ticket, idx) => {
      const entry = meta[idx];
      if (!entry) return;

      if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        deadTokenUsers.add(entry.row.user_id);
        return;
      }

      if (ticket.status === 'ok') {
        if (entry.kind === 'routine') {
          routineLogs.push({
            routine_id: entry.row.routine_id,
            sent_date: entry.row.local_date,
            sent_minute: entry.row.local_minute,
          });
        } else {
          nudgedUserIds.add(entry.row.user_id);
        }
      }
    });

    if (routineLogs.length > 0) {
      await admin
        .from('push_dispatch_log')
        .upsert(routineLogs, { onConflict: 'routine_id,sent_date,sent_minute' });
    }

    if (nudgedUserIds.size > 0) {
      await admin
        .from('notification_settings')
        .update({ last_habit_nudge_at: new Date().toISOString() })
        .in('user_id', Array.from(nudgedUserIds));
    }

    if (deadTokenUsers.size > 0) {
      await admin
        .from('notification_settings')
        .update({ expo_push_token: null })
        .in('user_id', Array.from(deadTokenUsers));
    }

    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    await admin.from('push_dispatch_log').delete().lt('sent_at', cutoff);

    return jsonResponse({
      ok: true,
      sentRoutines: routineLogs.length,
      sentHabitNudges: nudgedUserIds.size,
      clearedDeadTokens: deadTokenUsers.size,
      habitRpcError: habitRes.error?.message ?? null,
    });
  } catch (e) {
    return jsonResponse({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

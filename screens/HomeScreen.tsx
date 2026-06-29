import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AddRoutineInput from '../components/AddRoutineInput';
import BottomNav from '../components/BottomNav';
import CircularProgress from '../components/CircularProgress';
import HabitCard from '../components/HabitCard';
import QuoteCard from '../components/QuoteCard';
import RoutineItem from '../components/RoutineItem';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import {
  cancelRoutineNotifications,
  scheduleRoutineNotifications,
} from '../utils/notifications';

const AVATAR = require('../assets/icon.png');

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function getFormattedDate(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function HomeScreen() {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const fabScale = useRef(new Animated.Value(1)).current;

  // ─── routines helpers ───────────────────────────────────────────────────────

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime) => {
      const r: Routine = { id: Date.now().toString(), text, completed: false, createdAt: new Date(), period, startTime };
      const { startNotifId } = await scheduleRoutineNotifications(r);
      r.startNotifId = startNotifId;
      setRoutines((prev) => [r, ...prev]);
    },
    [],
  );

  const toggleRoutine = useCallback((id: string) => {
    setRoutines((prev) => prev.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r)));
  }, []);

  const deleteRoutine = useCallback((id: string) => {
    setRoutines((prev) => {
      const t = prev.find((r) => r.id === id);
      if (t) cancelRoutineNotifications(t);
      return prev.filter((r) => r.id !== id);
    });
  }, []);

  // ─── gamification ───────────────────────────────────────────────────────────

  const completedCount = routines.filter((r) => r.completed).length;
  const totalCount = routines.length;
  const dailyProgress = totalCount === 0 ? 0 : completedCount / totalCount;
  const totalXP = completedCount * 50;
  const level = Math.floor(totalXP / 300) + 1;
  const xpInLevel = totalXP % 300;
  const xpProgress = xpInLevel / 300;
  const displayXP = totalXP;
  const streak = completedCount; // simple streak = total completions

  // ─── FAB ────────────────────────────────────────────────────────────────────

  function onFabPress() {
    Animated.sequence([
      Animated.timing(fabScale, { toValue: 0.85, duration: 80, useNativeDriver: true }),
      Animated.spring(fabScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();
    setShowAddModal(true);
  }

  const statusBarH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;
  const BOTTOM_NAV_H = 60 + Math.max(insets.bottom, 8);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: BOTTOM_NAV_H + 80 }}
      >
        <View style={{ height: statusBarH + insets.top }} />

        {/* ── Header ─────────────────────────────────────────── */}
        <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
          <View style={styles.headerLeft}>
            <Image source={AVATAR} style={[styles.avatar, { width: s(36), height: s(36), borderRadius: s(18) }]} />
            <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
          </View>
          <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
            <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: s(Spacing.md + 4) }}>

          {/* ── Greeting ───────────────────────────────────────── */}
          <View style={[styles.greetRow, { marginBottom: s(Spacing.lg) }]}>
            <View style={styles.greetLeft}>
              <Text style={[styles.greeting, { color: colors.text, fontSize: s(FontSize.xxl) }]}>
                {getGreeting()}, there 👋
              </Text>
              <Text style={[styles.date, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                {getFormattedDate()}
              </Text>
            </View>
            {streak > 0 && (
              <View style={[styles.streakBadge, { backgroundColor: colors.primaryLight }]}>
                <Text style={styles.streakEmoji}>🔥</Text>
                <Text style={[styles.streakText, { color: colors.primary, fontSize: s(FontSize.xs) }]}>
                  {streak} {streak === 1 ? 'DAY' : 'DAYS'}
                </Text>
              </View>
            )}
          </View>

          {/* ── Progress Card ──────────────────────────────────── */}
          <View style={[styles.card, { backgroundColor: colors.surface, marginBottom: s(Spacing.md) }]}>
            {/* Ring */}
            <View style={styles.ringWrap}>
              <CircularProgress
                size={s(150)}
                strokeWidth={s(13)}
                progress={dailyProgress}
                color={colors.primary}
                bgColor={colors.border}
              />
              <View style={styles.ringCenter}>
                <Text style={[styles.ringPct, { color: colors.primary, fontSize: s(FontSize.xxl) }]}>
                  {Math.round(dailyProgress * 100)}%
                </Text>
                <Text style={[styles.ringLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>DAILY</Text>
              </View>
            </View>

            {/* Level / XP row */}
            <View style={styles.xpRow}>
              <Text style={[styles.levelText, { color: colors.text, fontSize: s(FontSize.xs) }]}>
                LEVEL {level}
              </Text>
              <Text style={[styles.xpText, { color: colors.primary, fontSize: s(FontSize.sm) }]}>
                {displayXP} XP
              </Text>
            </View>

            {/* XP bar */}
            <View style={[styles.xpTrack, { backgroundColor: colors.border }]}>
              <View style={[styles.xpFill, { backgroundColor: colors.primary, width: `${Math.round(xpProgress * 100)}%` }]} />
            </View>
          </View>

          {/* ── Quote Card ─────────────────────────────────────── */}
          <QuoteCard />

          {/* ── Today's Habits ─────────────────────────────────── */}
          {routines.length > 0 && (
            <>
              <View style={[styles.sectionHeader, { marginBottom: s(Spacing.sm + 2) }]}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.lg) }]}>
                  Today's Habits
                </Text>
                <TouchableOpacity>
                  <Text style={[styles.viewAll, { color: colors.primary, fontSize: s(FontSize.xs) }]}>VIEW ALL</Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: Spacing.sm }}
              >
                {routines.slice(0, 6).map((r) => (
                  <HabitCard key={r.id} routine={r} onCheckIn={toggleRoutine} />
                ))}
              </ScrollView>

              <View style={{ height: s(Spacing.md) }} />
            </>
          )}

          {/* ── Today's Tasks ──────────────────────────────────── */}
          <View style={[styles.sectionHeader, { marginBottom: 0 }]}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.lg) }]}>
              Today's Tasks
            </Text>
          </View>

          {routines.length === 0 ? (
            <View style={styles.emptyTasks}>
              <Ionicons name="clipboard-outline" size={s(36)} color={colors.border} />
              <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                No routines yet.{'\n'}Tap + to add your first one!
              </Text>
            </View>
          ) : (
            <View style={[styles.taskList, { backgroundColor: colors.surface }]}>
              {routines.map((r, i) => (
                <RoutineItem
                  key={r.id}
                  routine={r}
                  onToggle={toggleRoutine}
                  onDelete={deleteRoutine}
                />
              ))}
            </View>
          )}

        </View>
      </ScrollView>

      {/* ── FAB ──────────────────────────────────────────────── */}
      <Animated.View
        style={[
          styles.fabWrap,
          { bottom: BOTTOM_NAV_H + 12, transform: [{ scale: fabScale }] },
        ]}
      >
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
          onPress={onFabPress}
          activeOpacity={1}
        >
          <Ionicons name="add" size={s(28)} color="#fff" />
        </TouchableOpacity>
      </Animated.View>

      {/* ── Bottom Nav ───────────────────────────────────────── */}
      <View style={styles.navWrap}>
        <BottomNav activeIndex={0} />
      </View>

      <AddRoutineInput
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onAdd={addRoutine}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  // header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    paddingTop: Spacing.sm,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  avatar: { resizeMode: 'cover' },
  appName: { fontWeight: '800', letterSpacing: -0.3 },
  gearBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2,
  },

  // greeting
  greetRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  greetLeft: { flex: 1, marginRight: Spacing.sm },
  greeting: { fontWeight: '800', letterSpacing: -0.5, lineHeight: undefined },
  date: { fontWeight: '400', marginTop: 4 },
  streakBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full, marginTop: 4,
  },
  streakEmoji: { fontSize: 13 },
  streakText: { fontWeight: '800', letterSpacing: 0.5 },

  // progress card
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  ringWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md },
  ringCenter: {
    position: 'absolute', alignItems: 'center', justifyContent: 'center',
  },
  ringPct: { fontWeight: '800', letterSpacing: -1 },
  ringLabel: { fontWeight: '700', letterSpacing: 1.5, marginTop: 2 },
  xpRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    width: '100%', marginBottom: Spacing.sm,
  },
  levelText: { fontWeight: '800', letterSpacing: 1 },
  xpText: { fontWeight: '800' },
  xpTrack: { width: '100%', height: 7, borderRadius: Radius.full, overflow: 'hidden' },
  xpFill: { height: '100%', borderRadius: Radius.full },

  // sections
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3 },
  viewAll: { fontWeight: '800', letterSpacing: 1 },

  // tasks
  taskList: {
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.md,
    marginTop: Spacing.xs,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  emptyTasks: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.md },
  emptyText: { textAlign: 'center', lineHeight: 22, fontWeight: '500' },

  // fab
  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    width: 58, height: 58, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },

  // nav
  navWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});

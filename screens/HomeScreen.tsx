import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AddRoutineInput from '../components/AddRoutineInput';
import BottomNav from '../components/BottomNav';
import TimelineItem from '../components/TimelineItem';
import HabitsScreen from './HabitsScreen';
import CalendarScreen from './CalendarScreen';
import StatsScreen from './StatsScreen';
import ProfileScreen from './ProfileScreen';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { cancelRoutineNotifications, scheduleRoutineNotifications } from '../utils/notifications';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const AVATAR = require('../assets/icon.png') as number;
const PERIOD_ORDER: RoutinePeriod[] = ['morning', 'afternoon', 'evening', 'night'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface HomeProps { onLogout: () => void }

export default function HomeScreen({ onLogout }: HomeProps) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const fabScale = useRef(new Animated.Value(1)).current;

  // ─── data helpers ────────────────────────────────────────────────────────────

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime) => {
      const r: Routine = {
        id: Date.now().toString(),
        text,
        completed: false,
        createdAt: new Date(),
        period,
        startTime,
        completionHistory: [],
      };
      const { startNotifId } = await scheduleRoutineNotifications(r);
      r.startNotifId = startNotifId;
      setRoutines((prev) => [r, ...prev]);
    },
    [],
  );

  const toggleRoutine = useCallback((id: string) => {
    const today = toDateStr(new Date());
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const history = r.completionHistory ?? [];
        const wasCompleted = r.completed;
        const newHistory = wasCompleted
          ? history.filter((d) => d !== today)
          : [...history.filter((d) => d !== today), today];
        return { ...r, completed: !wasCompleted, completionHistory: newHistory };
      }),
    );
  }, []);

  const toggleDay = useCallback((id: string, dateStr: string) => {
    const today = toDateStr(new Date());
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const history = r.completionHistory ?? [];
        const newHistory = history.includes(dateStr)
          ? history.filter((d) => d !== dateStr)
          : [...history, dateStr];
        return { ...r, completed: newHistory.includes(today), completionHistory: newHistory };
      }),
    );
  }, []);

  const deleteRoutine = useCallback((id: string) => {
    setRoutines((prev) => {
      const t = prev.find((r) => r.id === id);
      if (t) cancelRoutineNotifications(t);
      return prev.filter((r) => r.id !== id);
    });
  }, []);

  // ─── derived stats ───────────────────────────────────────────────────────────

  const completedCount = routines.filter((r) => r.completed).length;
  const totalCount = routines.length;
  const pct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const remaining = totalCount - completedCount;

  // ─── grouping ────────────────────────────────────────────────────────────────

  const sections = PERIOD_ORDER.map((p) => ({
    period: p,
    config: PERIODS.find((c) => c.key === p)!,
    items: routines
      .filter((r) => r.period === p)
      .sort((a, b) => {
        if (!a.startTime) return 1;
        if (!b.startTime) return -1;
        return (a.startTime.hour * 60 + a.startTime.minute) - (b.startTime.hour * 60 + b.startTime.minute);
      }),
  })).filter((s) => s.items.length > 0);

  const ungrouped = routines.filter((r) => !r.period);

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

  const headerBlock = (
    <>
      <View style={{ height: statusBarH + insets.top }} />
      <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
        <View style={styles.headerLeft}>
          <Image
            source={AVATAR}
            style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
          />
          <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
            Go Routine
          </Text>
        </View>
        <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
          <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>

      {/* ── Tab 0: Daily Timeline ────────────────────────── */}
      {activeTab === 0 && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: BOTTOM_NAV_H + 80 }}
        >
          {headerBlock}

          <View style={{ paddingHorizontal: s(Spacing.md + 4) }}>
            {/* Progress Card */}
            <View style={[styles.progressCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.progressLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                TODAY'S ROUTINE
              </Text>
              <Text style={[styles.progressPct, { color: colors.text, fontSize: s(FontSize.xxxl) }]}>
                {pct}% Complete
              </Text>
              <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
                <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${pct}%` as `${number}%` }]} />
              </View>
              <Text style={[styles.progressSub, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                {totalCount === 0
                  ? 'Add your first routine below.'
                  : remaining === 0
                  ? 'All done! Great work today 🎉'
                  : `${remaining} habit${remaining !== 1 ? 's' : ''} remaining for peak focus.`}
              </Text>
            </View>

            {/* Period sections */}
            {sections.map((section) => (
              <View key={section.period} style={{ marginTop: s(Spacing.lg) }}>
                <View style={styles.sectionHeader}>
                  <Ionicons
                    name={section.config.icon as keyof typeof Ionicons.glyphMap}
                    size={s(20)}
                    color={section.config.color}
                  />
                  <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                    {section.config.label}
                  </Text>
                </View>
                <View style={{ marginTop: s(Spacing.sm) }}>
                  {section.items.map((routine, i) => (
                    <TimelineItem
                      key={routine.id}
                      routine={routine}
                      isFirst={i === 0}
                      isLast={i === section.items.length - 1}
                      onToggle={toggleRoutine}
                      onDelete={deleteRoutine}
                    />
                  ))}
                </View>
              </View>
            ))}

            {/* Ungrouped */}
            {ungrouped.length > 0 && (
              <View style={{ marginTop: s(Spacing.lg) }}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="list-outline" size={s(20)} color={colors.textMuted} />
                  <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                    General
                  </Text>
                </View>
                <View style={{ marginTop: s(Spacing.sm) }}>
                  {ungrouped.map((routine, idx) => (
                    <TimelineItem
                      key={routine.id}
                      routine={routine}
                      isFirst={idx === 0}
                      isLast={idx === ungrouped.length - 1}
                      onToggle={toggleRoutine}
                      onDelete={deleteRoutine}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Empty state */}
            {routines.length === 0 && (
              <View style={styles.empty}>
                <Ionicons name="clipboard-outline" size={s(52)} color={colors.border} />
                <Text style={[styles.emptyTitle, { color: colors.text, fontSize: s(FontSize.md) }]}>
                  No routines yet
                </Text>
                <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                  Tap + to add your first daily habit.
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* ── Tab 1: Habits Tracker ────────────────────────── */}
      {activeTab === 1 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image
                source={AVATAR}
                style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
              />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
                Go Routine
              </Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <HabitsScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onToggleDay={toggleDay}
            onDelete={deleteRoutine}
            onAddPress={onFabPress}
          />
        </>
      )}

      {/* ── Tab 2: Calendar ─────────────────────────────── */}
      {activeTab === 2 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image
                source={AVATAR}
                style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }}
              />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>
                Go Routine
              </Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <CalendarScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
          />
        </>
      )}

      {/* ── Tab 3: Stats ────────────────────────────────── */}
      {activeTab === 3 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <StatsScreen routines={routines} scrollPadBottom={BOTTOM_NAV_H + 80} />
        </>
      )}

      {/* ── Tab 4: Profile ──────────────────────────────── */}
      {activeTab === 4 && (
        <>
          <View style={{ height: statusBarH + insets.top }} />
          <View style={[styles.header, { paddingHorizontal: s(Spacing.md + 4) }]}>
            <View style={styles.headerLeft}>
              <Image source={AVATAR} style={{ width: s(36), height: s(36), borderRadius: s(18), resizeMode: 'cover' }} />
              <Text style={[styles.appName, { color: colors.primary, fontSize: s(FontSize.md) }]}>Go Routine</Text>
            </View>
            <TouchableOpacity style={[styles.gearBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="settings-outline" size={s(20)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <ProfileScreen
            routines={routines}
            scrollPadBottom={BOTTOM_NAV_H + 80}
            onLogout={onLogout}
          />
        </>
      )}

      {/* ── FAB (tab 0 only) ─────────────────────────────── */}
      {activeTab === 0 && (
        <Animated.View
          style={[styles.fabWrap, { bottom: BOTTOM_NAV_H + 16, transform: [{ scale: fabScale }] }]}
        >
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
            onPress={onFabPress}
            activeOpacity={1}
          >
            <Ionicons name="add" size={s(30)} color="#fff" />
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── Bottom Nav ───────────────────────────────────── */}
      <View style={styles.navWrap}>
        <BottomNav activeIndex={activeTab} onTabPress={setActiveTab} />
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

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  appName: { fontWeight: '800', letterSpacing: -0.3 },
  gearBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2,
  },

  progressCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  progressLabel: {
    fontWeight: '700', letterSpacing: 1.4,
    textTransform: 'uppercase', textAlign: 'center', marginBottom: Spacing.xs,
  },
  progressPct: { fontWeight: '800', letterSpacing: -1, textAlign: 'center', marginBottom: Spacing.md },
  barTrack: { width: '100%', height: 8, borderRadius: Radius.full, overflow: 'hidden', marginBottom: Spacing.sm },
  barFill: { height: '100%', borderRadius: Radius.full },
  progressSub: { textAlign: 'center', fontWeight: '400' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3 },

  empty: { alignItems: 'center', paddingTop: Spacing.xxl, paddingBottom: Spacing.xl, gap: Spacing.sm },
  emptyTitle: { fontWeight: '700' },
  emptyText: { fontWeight: '400', textAlign: 'center' },

  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },

  navWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});

import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AddRoutineInput from '../components/AddRoutineInput';
import EmptyState from '../components/EmptyState';
import RoutineItem from '../components/RoutineItem';
import StatsBar from '../components/StatsBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import {
  cancelRoutineNotifications,
  scheduleRoutineNotifications,
} from '../utils/notifications';

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function getFormattedDate(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

type FilterType = 'all' | 'active' | 'done';

export default function HomeScreen() {
  const { colors } = useColorScheme();
  const { s, isSmall } = useScale();
  const insets = useSafeAreaInsets();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const fabScale = useRef(new Animated.Value(1)).current;

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime) => {
      const newRoutine: Routine = {
        id: Date.now().toString(),
        text,
        completed: false,
        createdAt: new Date(),
        period,
        startTime,
      };
      const { startNotifId } = await scheduleRoutineNotifications(newRoutine);
      newRoutine.startNotifId = startNotifId;
      setRoutines((prev) => [newRoutine, ...prev]);
    },
    [],
  );

  const toggleRoutine = useCallback((id: string) => {
    setRoutines((prev) =>
      prev.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r)),
    );
  }, []);

  const deleteRoutine = useCallback((id: string) => {
    setRoutines((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) cancelRoutineNotifications(target);
      return prev.filter((r) => r.id !== id);
    });
  }, []);

  const clearCompleted = useCallback(() => {
    setRoutines((prev) => {
      prev.filter((r) => r.completed).forEach(cancelRoutineNotifications);
      return prev.filter((r) => !r.completed);
    });
  }, []);

  const filtered = routines.filter((r) => {
    if (filter === 'active') return !r.completed;
    if (filter === 'done') return r.completed;
    return true;
  });

  const completedCount = routines.filter((r) => r.completed).length;
  const statusBarH = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 44;

  function onFabPress() {
    Animated.sequence([
      Animated.timing(fabScale, { toValue: 0.88, duration: 80, useNativeDriver: true }),
      Animated.spring(fabScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();
    setShowAddModal(true);
  }

  const hPad = s(Spacing.md + 4);

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusBarH }]}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: hPad, paddingTop: s(Spacing.lg) }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            {/* Header */}
            <View style={[styles.header, { marginBottom: s(Spacing.lg) }]}>
              <View style={styles.headerLeft}>
                <Text style={[styles.greeting, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                  {getGreeting()} 👋
                </Text>
                <Text style={[styles.appTitle, { color: colors.text, fontSize: s(FontSize.xxxl) }]}>
                  Go Routine
                </Text>
                <Text style={[styles.date, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
                  {getFormattedDate()}
                </Text>
              </View>
              <View style={[
                styles.avatar,
                { backgroundColor: colors.primaryLight, width: s(44), height: s(44), borderRadius: s(22) },
              ]}>
                <Ionicons name="sparkles" size={s(20)} color={colors.primary} />
              </View>
            </View>

            {/* Stats */}
            <StatsBar routines={routines} />

            {/* Filters */}
            {routines.length > 0 && (
              <View style={[styles.filterRow, { marginBottom: s(Spacing.md) }]}>
                {(['all', 'active', 'done'] as FilterType[]).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[
                      styles.filterTab,
                      {
                        paddingHorizontal: s(isSmall ? 10 : 14),
                        paddingVertical: s(7),
                        backgroundColor: filter === f ? colors.primary : colors.surface,
                      },
                    ]}
                    onPress={() => setFilter(f)}
                    activeOpacity={0.8}
                  >
                    <Text style={[
                      styles.filterTabText,
                      { color: filter === f ? '#fff' : colors.textMuted, fontSize: s(FontSize.sm) },
                    ]}>
                      {f.charAt(0).toUpperCase() + f.slice(1)}
                    </Text>
                  </TouchableOpacity>
                ))}

                <View style={{ flex: 1 }} />

                {completedCount > 0 && (
                  <TouchableOpacity
                    style={[styles.clearBtn, { backgroundColor: colors.dangerLight }]}
                    onPress={clearCompleted}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="trash-outline" size={s(13)} color={colors.danger} />
                    <Text style={[styles.clearBtnText, { color: colors.danger, fontSize: s(FontSize.xs) }]}>
                      Clear done
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {routines.length > 0 && (
              <Text style={[styles.sectionCount, { color: colors.textMuted, fontSize: s(FontSize.xs), marginBottom: s(Spacing.sm) }]}>
                {filter === 'all'
                  ? `${routines.length} routine${routines.length !== 1 ? 's' : ''}`
                  : filter === 'active'
                  ? `${filtered.length} active`
                  : `${filtered.length} completed`}
              </Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <RoutineItem routine={item} onToggle={toggleRoutine} onDelete={deleteRoutine} />
        )}
        ListEmptyComponent={
          routines.length === 0 ? (
            <EmptyState />
          ) : (
            <View style={styles.noResults}>
              <Ionicons name="search-outline" size={s(26)} color={colors.border} />
              <Text style={[styles.noResultsText, { color: colors.textMuted, fontSize: s(FontSize.base) }]}>
                {filter === 'active' ? 'No active routines' : 'No completed routines yet'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={<View style={{ height: insets.bottom + 96 }} />}
      />

      {/* FAB */}
      <Animated.View style={[styles.fabWrap, { bottom: insets.bottom + 20, transform: [{ scale: fabScale }] }]}>
        <TouchableOpacity
          style={[
            styles.fab,
            {
              backgroundColor: colors.primary,
              shadowColor: colors.primary,
              width: s(56),
              height: s(56),
              borderRadius: s(28),
            },
          ]}
          onPress={onFabPress}
          activeOpacity={1}
        >
          <Ionicons name="add" size={s(26)} color="#fff" />
        </TouchableOpacity>
      </Animated.View>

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
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: { flex: 1, marginRight: Spacing.sm },
  greeting: { fontWeight: '500', marginBottom: 3 },
  appTitle: { fontWeight: '800', letterSpacing: -1, lineHeight: undefined },
  date: { fontWeight: '400', marginTop: 4 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  filterTab: {
    borderRadius: Radius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  filterTabText: { fontWeight: '600', letterSpacing: 0.1 },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radius.full,
  },
  clearBtnText: { fontWeight: '600' },
  sectionCount: {
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  noResults: { alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.xxl },
  noResultsText: { fontWeight: '500' },
  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
});

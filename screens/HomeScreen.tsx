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
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine, type RoutinePeriod, type RoutineTime } from '../types/routine';
import {
  cancelEndNotifications,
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
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const fabScale = useRef(new Animated.Value(1)).current;

  const addRoutine = useCallback(
    async (text: string, period?: RoutinePeriod, startTime?: RoutineTime, endTime?: RoutineTime) => {
      const newRoutine: Routine = {
        id: Date.now().toString(),
        text,
        completed: false,
        createdAt: new Date(),
        period,
        startTime,
        endTime,
      };
      const { startNotifId, endNotifIds } = await scheduleRoutineNotifications(newRoutine);
      newRoutine.startNotifId = startNotifId;
      newRoutine.endNotifIds = endNotifIds;
      setRoutines((prev) => [newRoutine, ...prev]);
    },
    [],
  );

  const toggleRoutine = useCallback((id: string) => {
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nowCompleted = !r.completed;
        if (nowCompleted) cancelEndNotifications(r);
        return { ...r, completed: nowCompleted };
      }),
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

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: statusBarH }]}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={[styles.greeting, { color: colors.textMuted }]}>
                  {getGreeting()} 👋
                </Text>
                <Text style={[styles.appTitle, { color: colors.text }]}>Go Routine</Text>
                <Text style={[styles.date, { color: colors.textMuted }]}>{getFormattedDate()}</Text>
              </View>
              <View style={[styles.avatar, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="sparkles" size={22} color={colors.primary} />
              </View>
            </View>

            {/* Stats */}
            <StatsBar routines={routines} />

            {/* Filter tabs + clear */}
            {routines.length > 0 && (
              <View style={styles.filterRow}>
                {(['all', 'active', 'done'] as FilterType[]).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[
                      styles.filterTab,
                      filter === f
                        ? { backgroundColor: colors.primary }
                        : { backgroundColor: colors.surface },
                    ]}
                    onPress={() => setFilter(f)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.filterTabText,
                        { color: filter === f ? '#fff' : colors.textMuted },
                      ]}
                    >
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
                    <Ionicons name="trash-outline" size={13} color={colors.danger} />
                    <Text style={[styles.clearBtnText, { color: colors.danger }]}>Clear done</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Section count */}
            {routines.length > 0 && (
              <Text style={[styles.sectionCount, { color: colors.textMuted }]}>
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
              <Ionicons name="search-outline" size={28} color={colors.border} />
              <Text style={[styles.noResultsText, { color: colors.textMuted }]}>
                {filter === 'active' ? 'No active routines' : 'No completed routines yet'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={<View style={{ height: 100 }} />}
      />

      {/* FAB */}
      <Animated.View style={[styles.fabWrap, { transform: [{ scale: fabScale }] }]}>
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
          onPress={onFabPress}
          activeOpacity={1}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </TouchableOpacity>
      </Animated.View>

      {/* Add Routine Modal */}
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
  listContent: {
    paddingHorizontal: Spacing.md + 4,
    paddingTop: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.lg,
  },
  greeting: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    marginBottom: 3,
  },
  appTitle: {
    fontSize: FontSize.xxxl,
    fontWeight: '800',
    letterSpacing: -1.2,
    lineHeight: 40,
  },
  date: {
    fontSize: FontSize.sm,
    fontWeight: '400',
    marginTop: 4,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  filterTab: {
    paddingHorizontal: Spacing.md - 2,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  filterTabText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radius.full,
  },
  clearBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  sectionCount: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
  },
  noResults: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.xxl,
  },
  noResultsText: {
    fontSize: FontSize.base,
    fontWeight: '500',
  },
  fabWrap: {
    position: 'absolute',
    bottom: 32,
    right: 24,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
});

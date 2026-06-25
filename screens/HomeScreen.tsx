import React, { useCallback, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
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
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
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
        // Cancel alarm when completing; re-schedule would need the full routine object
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
  const statusBarHeight = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 44;

  return (
    <View style={[styles.safeArea, { backgroundColor: colors.background, paddingTop: statusBarHeight }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <Text style={[styles.greeting, { color: colors.textSecondary }]}>
                    {getGreeting()} 👋
                  </Text>
                  <Text style={[styles.title, { color: colors.text }]}>Go Routine</Text>
                  <Text style={[styles.date, { color: colors.textMuted }]}>
                    {getFormattedDate()}
                  </Text>
                </View>
                <View style={[styles.avatarBadge, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="sunny" size={22} color={colors.primary} />
                </View>
              </View>

              <StatsBar routines={routines} />
              <AddRoutineInput onAdd={addRoutine} />

              {routines.length > 0 && (
                <View style={styles.filterRow}>
                  {(['all', 'active', 'done'] as FilterType[]).map((f) => (
                    <TouchableOpacity
                      key={f}
                      style={[
                        styles.filterTab,
                        { backgroundColor: filter === f ? colors.primary : colors.surfaceAlt },
                      ]}
                      onPress={() => setFilter(f)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.filterTabText,
                          { color: filter === f ? '#fff' : colors.textSecondary },
                        ]}
                      >
                        {f.charAt(0).toUpperCase() + f.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  ))}

                  {completedCount > 0 && (
                    <TouchableOpacity
                      style={[styles.clearBtn, { borderColor: colors.danger }]}
                      onPress={clearCompleted}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="trash-outline" size={12} color={colors.danger} />
                      <Text style={[styles.clearBtnText, { color: colors.danger }]}>
                        Clear done
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {routines.length > 0 && (
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                    {filter === 'all'
                      ? `${routines.length} routine${routines.length !== 1 ? 's' : ''}`
                      : filter === 'active'
                      ? `${filtered.length} active`
                      : `${filtered.length} completed`}
                  </Text>
                </View>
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
                <Text style={[styles.noResultsText, { color: colors.textMuted }]}>
                  {filter === 'active' ? 'No active tasks' : 'No completed tasks yet'}
                </Text>
              </View>
            )
          }
          ListFooterComponent={<View style={styles.footer} />}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  listContent: {
    paddingHorizontal: Spacing.md + 4,
    paddingTop: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  headerLeft: { flex: 1 },
  greeting: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  title: {
    fontSize: FontSize.xxxl,
    fontWeight: '800',
    letterSpacing: -1,
    lineHeight: 38,
  },
  date: {
    fontSize: FontSize.sm,
    fontWeight: '400',
    marginTop: 4,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm - 2,
    marginBottom: Spacing.md,
    flexWrap: 'wrap',
  },
  filterTab: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
  },
  filterTabText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    gap: 4,
    marginLeft: 'auto',
  },
  clearBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  sectionHeader: { marginBottom: Spacing.sm },
  sectionTitle: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  noResults: {
    alignItems: 'center',
    paddingTop: Spacing.xxl,
  },
  noResultsText: {
    fontSize: FontSize.base,
    fontWeight: '500',
  },
  footer: { height: Spacing.xxl },
});

import React, { useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PERIODS, type Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { formatTime } from '../utils/notifications';

interface Props {
  routine: Routine;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function RoutineItem({ routine, onToggle, onDelete }: Props) {
  const { colors } = useColorScheme();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const deleteAnim = useRef(new Animated.Value(1)).current;

  const period = PERIODS.find((p) => p.key === routine.period);
  const hasTime = routine.startTime || routine.endTime;

  function handleToggle() {
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.96, duration: 80, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, tension: 300, friction: 10 }),
    ]).start();
    onToggle(routine.id);
  }

  function handleDelete() {
    Animated.timing(deleteAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(
      () => onDelete(routine.id)
    );
  }

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: routine.completed ? colors.successLight : colors.border,
          transform: [{ scale: scaleAnim }],
          opacity: deleteAnim,
        },
      ]}
    >
      {/* Checkbox */}
      <TouchableOpacity
        style={styles.checkboxArea}
        onPress={handleToggle}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <View
          style={[
            styles.checkbox,
            routine.completed
              ? { backgroundColor: colors.success, borderColor: colors.success }
              : { backgroundColor: 'transparent', borderColor: colors.border },
          ]}
        >
          {routine.completed && <Ionicons name="checkmark" size={14} color="#fff" />}
        </View>
      </TouchableOpacity>

      {/* Text + badges */}
      <TouchableOpacity style={styles.textArea} onPress={handleToggle} activeOpacity={0.8}>
        <Text
          style={[
            styles.taskText,
            {
              color: routine.completed ? colors.textMuted : colors.text,
              textDecorationLine: routine.completed ? 'line-through' : 'none',
            },
          ]}
          numberOfLines={2}
        >
          {routine.text}
        </Text>

        <View style={styles.badgeRow}>
          {/* Period badge */}
          {period && (
            <View style={[styles.badge, { backgroundColor: period.bg }]}>
              <Ionicons name={period.icon as any} size={11} color={period.color} />
              <Text style={[styles.badgeText, { color: period.color }]}>{period.label}</Text>
            </View>
          )}

          {/* Time range badge */}
          {hasTime && (
            <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="time-outline" size={11} color={colors.primary} />
              <Text style={[styles.badgeText, { color: colors.primary }]}>
                {routine.startTime ? formatTime(routine.startTime) : '—'}
                {' → '}
                {routine.endTime ? formatTime(routine.endTime) : '—'}
              </Text>
              {/* Bell = alarm active; bell-off = completed (alarm cancelled) */}
              <Ionicons
                name={routine.completed ? 'notifications-off-outline' : 'notifications-outline'}
                size={11}
                color={routine.completed ? colors.textMuted : colors.primary}
              />
            </View>
          )}
        </View>
      </TouchableOpacity>

      {/* Delete */}
      <TouchableOpacity
        style={[styles.deleteBtn, { backgroundColor: colors.dangerLight }]}
        onPress={handleDelete}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="trash-outline" size={16} color={colors.danger} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm + 2,
    shadowColor: '#6C63FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  checkboxArea: { marginRight: Spacing.sm + 2 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: Radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textArea: {
    flex: 1,
    marginRight: Spacing.sm,
    gap: Spacing.xs,
  },
  taskText: {
    fontSize: FontSize.base,
    fontWeight: '500',
    lineHeight: 22,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    gap: 4,
  },
  badgeText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

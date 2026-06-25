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
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const checkScale = useRef(new Animated.Value(routine.completed ? 1 : 0)).current;

  const period = PERIODS.find((p) => p.key === routine.period);
  const hasTime = routine.startTime && routine.endTime;

  function handleToggle() {
    const willComplete = !routine.completed;
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.97, duration: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, tension: 260, friction: 9 }),
    ]).start();
    Animated.spring(checkScale, {
      toValue: willComplete ? 1 : 0,
      useNativeDriver: true,
      tension: 280,
      friction: 8,
    }).start();
    Animated.timing(opacityAnim, {
      toValue: willComplete ? 0.55 : 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
    onToggle(routine.id);
  }

  function handleDelete() {
    Animated.parallel([
      Animated.timing(scaleAnim, { toValue: 0.92, duration: 150, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => onDelete(routine.id));
  }

  const accentColor = period?.color ?? colors.primary;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          transform: [{ scale: scaleAnim }],
          opacity: opacityAnim,
          shadowColor: colors.shadow,
        },
      ]}
    >
      {/* Left accent bar */}
      <View style={[styles.accentBar, { backgroundColor: routine.completed ? colors.border : accentColor }]} />

      {/* Checkbox */}
      <TouchableOpacity
        style={styles.checkArea}
        onPress={handleToggle}
        activeOpacity={0.7}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <View
          style={[
            styles.checkbox,
            {
              borderColor: routine.completed ? accentColor : colors.border,
              backgroundColor: routine.completed ? accentColor : 'transparent',
            },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            <Ionicons name="checkmark" size={13} color="#fff" />
          </Animated.View>
        </View>
      </TouchableOpacity>

      {/* Content */}
      <TouchableOpacity style={styles.content} onPress={handleToggle} activeOpacity={0.8}>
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

        <View style={styles.metaRow}>
          {/* Period */}
          {period && (
            <View style={[styles.tag, { backgroundColor: period.bg }]}>
              <Ionicons name={period.icon as any} size={10} color={period.color} />
              <Text style={[styles.tagText, { color: period.color }]}>{period.label}</Text>
            </View>
          )}
          {/* Time range */}
          {hasTime && (
            <View style={[styles.tag, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="time-outline" size={10} color={colors.textMuted} />
              <Text style={[styles.tagText, { color: colors.textMuted }]}>
                {formatTime(routine.startTime!)} – {formatTime(routine.endTime!)}
              </Text>
              <Ionicons
                name={routine.completed ? 'notifications-off-outline' : 'notifications-outline'}
                size={10}
                color={routine.completed ? colors.border : colors.primary}
              />
            </View>
          )}
        </View>
      </TouchableOpacity>

      {/* Delete */}
      <TouchableOpacity
        style={styles.deleteBtn}
        onPress={handleDelete}
        activeOpacity={0.65}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="trash-outline" size={15} color={colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.lg,
    marginBottom: Spacing.sm + 2,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  accentBar: {
    width: 4,
    alignSelf: 'stretch',
  },
  checkArea: {
    paddingLeft: Spacing.md,
    paddingRight: Spacing.sm,
    paddingVertical: Spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: Radius.xs + 1,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingRight: Spacing.sm,
    gap: Spacing.xs,
  },
  taskText: {
    fontSize: FontSize.base,
    fontWeight: '500',
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm - 1,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  tagText: {
    fontSize: FontSize.xs - 1,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  deleteBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
});

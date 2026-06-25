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
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { formatTime } from '../utils/notifications';

interface Props {
  routine: Routine;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function RoutineItem({ routine, onToggle, onDelete }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const checkScale = useRef(new Animated.Value(routine.completed ? 1 : 0)).current;

  const period = PERIODS.find((p) => p.key === routine.period);
  const hasTime = !!routine.startTime;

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
  const checkSize = s(22);
  const pad = s(Spacing.md);
  const padSm = s(Spacing.sm);

  return (
    <Animated.View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          transform: [{ scale: scaleAnim }],
          opacity: opacityAnim,
          shadowColor: colors.shadow,
          marginBottom: s(Spacing.sm + 2),
        },
      ]}
    >
      {/* Left accent bar */}
      <View style={[styles.accentBar, { backgroundColor: routine.completed ? colors.border : accentColor }]} />

      {/* Checkbox */}
      <TouchableOpacity
        style={[styles.checkArea, { paddingLeft: pad, paddingRight: padSm, paddingVertical: pad }]}
        onPress={handleToggle}
        activeOpacity={0.7}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <View
          style={[
            styles.checkbox,
            {
              width: checkSize,
              height: checkSize,
              borderColor: routine.completed ? accentColor : colors.border,
              backgroundColor: routine.completed ? accentColor : 'transparent',
            },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            <Ionicons name="checkmark" size={s(13)} color="#fff" />
          </Animated.View>
        </View>
      </TouchableOpacity>

      {/* Content */}
      <TouchableOpacity
        style={[styles.content, { paddingVertical: pad, paddingRight: padSm }]}
        onPress={handleToggle}
        activeOpacity={0.8}
      >
        <Text
          style={[
            styles.taskText,
            {
              color: routine.completed ? colors.textMuted : colors.text,
              textDecorationLine: routine.completed ? 'line-through' : 'none',
              fontSize: s(FontSize.base),
            },
          ]}
          numberOfLines={2}
        >
          {routine.text}
        </Text>

        <View style={styles.metaRow}>
          {period && (
            <View style={[styles.tag, { backgroundColor: period.bg }]}>
              <Ionicons name={period.icon as any} size={s(10)} color={period.color} />
              <Text style={[styles.tagText, { color: period.color, fontSize: s(FontSize.xs - 1) }]}>
                {period.label}
              </Text>
            </View>
          )}
          {hasTime && (
            <View style={[styles.tag, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="alarm-outline" size={s(10)} color={colors.textMuted} />
              <Text style={[styles.tagText, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
                {formatTime(routine.startTime!)}
              </Text>
              <Ionicons
                name={routine.completed ? 'notifications-off-outline' : 'notifications-outline'}
                size={s(10)}
                color={routine.completed ? colors.border : colors.primary}
              />
            </View>
          )}
        </View>
      </TouchableOpacity>

      {/* Delete */}
      <TouchableOpacity
        style={[styles.deleteBtn, { paddingHorizontal: pad, paddingVertical: pad }]}
        onPress={handleDelete}
        activeOpacity={0.65}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="trash-outline" size={s(15)} color={colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.lg,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  accentBar: { width: 4, alignSelf: 'stretch' },
  checkArea: {},
  checkbox: {
    borderRadius: Radius.xs + 1,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flex: 1, gap: Spacing.xs },
  taskText: {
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
  tagText: { fontWeight: '600', letterSpacing: 0.1 },
  deleteBtn: {},
});

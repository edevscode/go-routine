import React, { useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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

  function handleToggle() {
    const willComplete = !routine.completed;
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.98, duration: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, tension: 260, friction: 9 }),
    ]).start();
    Animated.spring(checkScale, { toValue: willComplete ? 1 : 0, useNativeDriver: true, tension: 280, friction: 8 }).start();
    Animated.timing(opacityAnim, { toValue: willComplete ? 0.55 : 1, duration: 200, useNativeDriver: true }).start();
    onToggle(routine.id);
  }

  function handleDelete() {
    Animated.parallel([
      Animated.timing(scaleAnim, { toValue: 0.92, duration: 150, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => onDelete(routine.id));
  }

  const sub = routine.completed
    ? 'Completed'
    : routine.startTime
    ? `Reminder at ${formatTime(routine.startTime)}`
    : period?.label ?? 'Daily routine';

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }], opacity: opacityAnim }}>
      <View style={[styles.row, { borderBottomColor: colors.border }]}>
        {/* Circular checkbox */}
        <TouchableOpacity
          onPress={handleToggle}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <View
            style={[
              styles.checkbox,
              {
                width: s(24),
                height: s(24),
                borderRadius: s(12),
                borderColor: routine.completed ? colors.primary : colors.border,
                backgroundColor: routine.completed ? colors.primary : 'transparent',
                borderWidth: routine.completed ? 0 : 2,
              },
            ]}
          >
            <Animated.View style={{ transform: [{ scale: checkScale }] }}>
              <Ionicons name="checkmark" size={s(14)} color="#fff" />
            </Animated.View>
          </View>
        </TouchableOpacity>

        {/* Text */}
        <TouchableOpacity style={styles.textCol} onPress={handleToggle} activeOpacity={0.7}>
          <Text
            style={[
              styles.title,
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
          <Text style={[styles.sub, { color: routine.completed ? colors.success : colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
            {sub}
          </Text>
        </TouchableOpacity>

        {/* Delete (acts as drag handle visually) */}
        <TouchableOpacity
          onPress={handleDelete}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.handle}
        >
          <Ionicons name="ellipsis-vertical" size={s(18)} color={colors.border} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  checkbox: { alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1, gap: 3 },
  title: { fontWeight: '600', lineHeight: 21 },
  sub: { fontWeight: '500' },
  handle: { padding: 4 },
});

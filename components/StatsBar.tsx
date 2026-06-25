import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  routines: Routine[];
}

export default function StatsBar({ routines }: Props) {
  const { colors } = useColorScheme();
  const progressAnim = useRef(new Animated.Value(0)).current;

  const total = routines.length;
  const done = routines.filter((r) => r.completed).length;
  const progress = total === 0 ? 0 : done / total;
  const allDone = total > 0 && done === total;

  useEffect(() => {
    Animated.spring(progressAnim, {
      toValue: progress,
      useNativeDriver: false,
      tension: 60,
      friction: 10,
    }).start();
  }, [progress]);

  if (total === 0) return null;

  const barColor = allDone ? colors.success : colors.primary;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.fraction, { color: colors.text }]}>
            {done}
            <Text style={[styles.fractionTotal, { color: colors.textMuted }]}>/{total}</Text>
          </Text>
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            {allDone ? 'All done — great work! 🎉' : `routine${done !== 1 ? 's' : ''} complete`}
          </Text>
        </View>
        <Text style={[styles.pct, { color: allDone ? colors.success : colors.primary }]}>
          {Math.round(progress * 100)}%
        </Text>
      </View>

      {/* Progress track */}
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: barColor,
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: Spacing.sm + 2,
  },
  fraction: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  fractionTotal: {
    fontSize: FontSize.md,
    fontWeight: '500',
  },
  label: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    marginTop: 1,
  },
  pct: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  track: {
    height: 7,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.full,
  },
});

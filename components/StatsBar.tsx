import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  routines: Routine[];
}

export default function StatsBar({ routines }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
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
    <View style={[styles.card, { backgroundColor: colors.surface, shadowColor: colors.shadow, padding: s(Spacing.md), marginBottom: s(Spacing.md) }]}>
      <View style={[styles.topRow, { marginBottom: s(Spacing.sm + 2) }]}>
        <View>
          <Text style={[styles.fraction, { color: colors.text, fontSize: s(FontSize.xl) }]}>
            {done}
            <Text style={[styles.fractionTotal, { color: colors.textMuted, fontSize: s(FontSize.md) }]}>/{total}</Text>
          </Text>
          <Text style={[styles.label, { color: colors.textSecondary, fontSize: s(FontSize.sm) }]}>
            {allDone ? 'All done — great work! 🎉' : `routine${done !== 1 ? 's' : ''} complete`}
          </Text>
        </View>
        <Text style={[styles.pct, { color: allDone ? colors.success : colors.primary, fontSize: s(FontSize.lg) }]}>
          {Math.round(progress * 100)}%
        </Text>
      </View>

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
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  fraction: { fontWeight: '800', letterSpacing: -0.5 },
  fractionTotal: { fontWeight: '500' },
  label: { fontWeight: '500', marginTop: 1 },
  pct: { fontWeight: '800', letterSpacing: -0.5 },
  track: { height: 7, borderRadius: Radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.full },
});

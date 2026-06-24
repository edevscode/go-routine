import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  routines: Routine[];
}

export default function StatsBar({ routines }: Props) {
  const { colors } = useColorScheme();
  const total = routines.length;
  const done = routines.filter((r) => r.completed).length;
  const progress = total === 0 ? 0 : done / total;

  if (total === 0) return null;

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <View style={styles.statItem}>
          <Ionicons name="list-outline" size={16} color={colors.primary} />
          <Text style={[styles.statValue, { color: colors.text }]}>{total}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>total</Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.statItem}>
          <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
          <Text style={[styles.statValue, { color: colors.text }]}>{done}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>done</Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.statItem}>
          <Ionicons name="time-outline" size={16} color={colors.accent} />
          <Text style={[styles.statValue, { color: colors.text }]}>{total - done}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>left</Text>
        </View>
      </View>

      <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${progress * 100}%`,
              backgroundColor: progress === 1 ? colors.success : colors.primary,
            },
          ]}
        />
      </View>
      <Text style={[styles.progressText, { color: colors.textSecondary }]}>
        {progress === 1
          ? '🎉 All done! Great work!'
          : `${Math.round(progress * 100)}% complete`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  statItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  statValue: {
    fontSize: FontSize.md,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  divider: {
    width: 1,
    height: 20,
  },
  progressTrack: {
    height: 6,
    borderRadius: Radius.full,
    overflow: 'hidden',
    marginBottom: Spacing.xs,
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.full,
  },
  progressText: {
    fontSize: FontSize.xs,
    fontWeight: '500',
    textAlign: 'center',
  },
});

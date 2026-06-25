import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';

export default function EmptyState() {
  const { colors } = useColorScheme();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 70, friction: 12 }),
    ]).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.07, duration: 1600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1600, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <Animated.View
      style={[styles.container, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
    >
      <Animated.View
        style={[
          styles.iconCircle,
          { backgroundColor: colors.primaryLight, transform: [{ scale: pulseAnim }] },
        ]}
      >
        <Ionicons name="sparkles-outline" size={42} color={colors.primary} />
      </Animated.View>

      <Text style={[styles.title, { color: colors.text }]}>No routines yet</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        Build powerful daily habits.{'\n'}Tap the button below to add your first routine.
      </Text>

      {/* Arrow hint pointing down */}
      <View style={styles.arrowHint}>
        <Ionicons name="arrow-down-outline" size={18} color={colors.primary} />
        <Text style={[styles.arrowText, { color: colors.textMuted }]}>Tap + to get started</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingTop: Spacing.xxl + 8,
    paddingHorizontal: Spacing.xl,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg + 4,
  },
  title: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.base,
    lineHeight: 23,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  arrowHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  arrowText: {
    fontSize: FontSize.sm,
    fontWeight: '500',
  },
});

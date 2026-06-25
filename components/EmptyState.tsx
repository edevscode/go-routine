import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Spacing } from '../constants/theme';

export default function EmptyState() {
  const { colors } = useColorScheme();
  const { s, isSmall } = useScale();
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

  const iconSize = s(isSmall ? 76 : 90);
  const sparkleSize = s(isSmall ? 34 : 42);

  return (
    <Animated.View
      style={[
        styles.container,
        {
          paddingTop: s(isSmall ? Spacing.xl : Spacing.xxl + 8),
          paddingHorizontal: s(Spacing.xl),
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.iconCircle,
          {
            backgroundColor: colors.primaryLight,
            width: iconSize,
            height: iconSize,
            borderRadius: iconSize / 2,
            marginBottom: s(Spacing.lg),
            transform: [{ scale: pulseAnim }],
          },
        ]}
      >
        <Ionicons name="sparkles-outline" size={sparkleSize} color={colors.primary} />
      </Animated.View>

      <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.xl) }]}>
        No routines yet
      </Text>
      <Text style={[styles.subtitle, { color: colors.textMuted, fontSize: s(FontSize.base), marginBottom: s(Spacing.lg) }]}>
        Build powerful daily habits.{'\n'}Tap the button below to add your first routine.
      </Text>

      <View style={styles.arrowHint}>
        <Ionicons name="arrow-down-outline" size={s(18)} color={colors.primary} />
        <Text style={[styles.arrowText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
          Tap + to get started
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center' },
  iconCircle: { alignItems: 'center', justifyContent: 'center' },
  title: {
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: Spacing.sm,
  },
  subtitle: {
    lineHeight: 23,
    textAlign: 'center',
  },
  arrowHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  arrowText: { fontWeight: '500' },
});

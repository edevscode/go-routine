import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize } from '../constants/theme';

const TABS = [
  { icon: 'home-outline', activeIcon: 'home', label: 'Home' },
  { icon: 'grid-outline', activeIcon: 'grid', label: 'Habits' },
  { icon: 'calendar-outline', activeIcon: 'calendar', label: 'Calendar' },
  { icon: 'bar-chart-outline', activeIcon: 'bar-chart', label: 'Stats' },
  { icon: 'person-outline', activeIcon: 'person', label: 'Profile' },
] as const;

interface Props {
  activeIndex?: number;
  onTabPress?: (index: number) => void;
}

export default function BottomNav({ activeIndex = 0, onTabPress }: Props) {
  const { colors } = useColorScheme();
  const insets = useSafeAreaInsets();
  const { s } = useScale();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          paddingBottom: Math.max(insets.bottom, 8),
          borderTopColor: colors.border,
        },
      ]}
    >
      {TABS.map((tab, i) => {
        const active = i === activeIndex;
        return (
          <TouchableOpacity
            key={i}
            style={styles.tab}
            activeOpacity={0.7}
            onPress={() => onTabPress?.(i)}
          >
            <View style={active ? [styles.activeIndicator, { backgroundColor: colors.primaryLight }] : undefined}>
              <Ionicons
                name={(active ? tab.activeIcon : tab.icon) as keyof typeof Ionicons.glyphMap}
                size={s(22)}
                color={active ? colors.primary : colors.textMuted}
              />
            </View>
            <Text
              style={[
                styles.label,
                {
                  color: active ? colors.primary : colors.textMuted,
                  fontSize: s(FontSize.xs - 1),
                  fontWeight: active ? '700' : '400',
                },
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    gap: 2,
  },
  activeIndicator: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  label: { letterSpacing: 0.2 },
});

import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';

const TABS = [
  { icon: 'home-outline', activeIcon: 'home' },
  { icon: 'calendar-outline', activeIcon: 'calendar' },
  { icon: 'grid-outline', activeIcon: 'grid' },
  { icon: 'bar-chart-outline', activeIcon: 'bar-chart' },
  { icon: 'person-outline', activeIcon: 'person' },
] as const;

interface Props {
  activeIndex?: number;
}

export default function BottomNav({ activeIndex = 0 }: Props) {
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
          <TouchableOpacity key={i} style={styles.tab} activeOpacity={0.7}>
            <View style={active ? [styles.activeIndicator, { backgroundColor: colors.primaryLight }] : undefined}>
              <Ionicons
                name={(active ? tab.activeIcon : tab.icon) as any}
                size={s(24)}
                color={active ? colors.primary : colors.textMuted}
              />
            </View>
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
    paddingTop: 10,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  activeIndicator: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
});

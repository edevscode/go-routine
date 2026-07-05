import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';

export interface BannerPayload {
  title: string;
  body: string;
}

interface Props {
  notification: BannerPayload | null;
  onDismiss: () => void;
}

const BANNER_H = 80;
const ANIM_OUT = -BANNER_H - 20;

export default function NotificationBanner({ notification, onDismiss }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();

  const translateY = useRef(new Animated.Value(ANIM_OUT)).current;
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevNotif = useRef<BannerPayload | null>(null);

  useEffect(() => {
    if (notification) {
      prevNotif.current = notification;
      if (timerRef.current) clearTimeout(timerRef.current);

      Animated.spring(translateY, {
        toValue: 0,
        damping: 20,
        stiffness: 250,
        mass: 0.8,
        useNativeDriver: true,
      }).start();

      timerRef.current = setTimeout(() => {
        dismiss();
      }, 4000);
    } else {
      dismiss();
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [notification]);

  function dismiss() {
    if (timerRef.current) clearTimeout(timerRef.current);
    Animated.timing(translateY, {
      toValue: ANIM_OUT,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      prevNotif.current = null;
      onDismiss();
    });
  }

  const payload = notification ?? prevNotif.current;

  return (
    <Animated.View
      style={[
        styles.banner,
        {
          top: insets.top + 10,
          backgroundColor: colors.surface,
          transform: [{ translateY }],
        },
      ]}
      pointerEvents={payload ? 'box-none' : 'none'}
    >
      <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
        <Ionicons name="notifications" size={20} color={colors.primary} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {payload?.title}
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
          {payload?.body}
        </Text>
      </View>
      <TouchableOpacity onPress={dismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text:  { flex: 1 },
  title: { fontWeight: '700', fontSize: 14, marginBottom: 2 },
  body:  { fontSize: 12 },
});

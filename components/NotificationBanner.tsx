import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const { colors } = useColorScheme();
  const insets = useSafeAreaInsets();

  // Keep the value stable — never unmount this component
  const translateY = useRef(new Animated.Value(ANIM_OUT)).current;
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevNotif = useRef<BannerPayload | null>(null);

  useEffect(() => {
    if (notification) {
      prevNotif.current = notification;

      // Cancel any running dismiss timer
      if (timerRef.current) clearTimeout(timerRef.current);

      // Slide in
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 250,
        mass: 0.8,
      }).start();

      // Auto-dismiss after 4 s
      timerRef.current = setTimeout(slideOut, 4000);
    } else {
      slideOut();
    }

    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notification]);

  function slideOut() {
    if (timerRef.current) clearTimeout(timerRef.current);
    Animated.timing(translateY, {
      toValue: ANIM_OUT,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      prevNotif.current = null;
      onDismiss();
    });
  }

  // Use the last known non-null payload so the text stays visible during slide-out
  const payload = notification ?? prevNotif.current;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          top: insets.top + 10,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: '#000',
          transform: [{ translateY }],
        },
      ]}
      pointerEvents={payload ? 'box-none' : 'none'}
    >
      {payload && (
        <TouchableOpacity style={styles.inner} onPress={slideOut} activeOpacity={0.85}>
          <View style={[styles.iconWrap, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="alarm" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {payload.title}
            </Text>
            <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
              {payload.body}
            </Text>
          </View>
          <TouchableOpacity onPress={slideOut} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 12,
    right: 12,
    minHeight: BANNER_H,
    borderRadius: 18,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 20,
    zIndex: 99999,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: { fontWeight: '700', fontSize: 14, marginBottom: 2 },
  body:  { fontWeight: '400', fontSize: 13, lineHeight: 18 },
});

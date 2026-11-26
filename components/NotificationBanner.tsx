import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { SNOOZE_MINUTES } from '../utils/notifications';

export interface BannerPayload {
  title: string;
  body: string;
  routineId?: string;
  routineText?: string;
  isAlarm?: boolean;
}

interface Props {
  notification: BannerPayload | null;
  onDismiss: () => void;
  onMarkDone?: (routineId: string, routineText?: string) => void;
  onSnooze?: (routineId: string, routineText?: string) => void;
}

const ANIM_OUT = -240;

export default function NotificationBanner({
  notification,
  onDismiss,
  onMarkDone,
  onSnooze,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();

  const translateY = useRef(new Animated.Value(ANIM_OUT)).current;
  const timerRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevNotif  = useRef<BannerPayload | null>(null);
  const isMounted  = useRef(false);

  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true;
      if (!notification) return;
    }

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

      // Keep alarm banners visible longer so user can tap Mark Done / Snooze
      const durationMs = notification.isAlarm && notification.routineId ? 9000 : 4000;
      timerRef.current = setTimeout(() => {
        dismiss();
      }, durationMs);
    } else if (prevNotif.current) {
      dismiss();
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [notification]); // eslint-disable-line react-hooks/exhaustive-deps

  function dismiss() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.timing(translateY, {
      toValue: ANIM_OUT,
      duration: 240,
      useNativeDriver: true,
    }).start(() => {
      prevNotif.current = null;
      onDismiss();
    });
  }

  const payload = notification ?? prevNotif.current;
  if (!payload) return null;

  const showActions = Boolean(payload.isAlarm && payload.routineId);

  function handleDone() {
    if (payload?.routineId && onMarkDone) {
      onMarkDone(payload.routineId, payload.routineText ?? payload.title);
    }
    dismiss();
  }

  function handleSnooze() {
    if (payload?.routineId && onSnooze) {
      onSnooze(payload.routineId, payload.routineText ?? payload.title);
    }
    dismiss();
  }

  return (
    <Animated.View
      style={[
        styles.banner,
        {
          top: insets.top + 10,
          backgroundColor: colors.surface,
          borderColor: payload?.isAlarm ? colors.primary + '55' : colors.border,
          transform: [{ translateY }],
        },
      ]}
      pointerEvents={payload ? 'auto' : 'none'}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
          <Ionicons
            name={payload?.isAlarm ? 'alarm' : 'notifications'}
            size={20}
            color={colors.primary}
          />
        </View>
        <View style={styles.text}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {payload?.title}
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
            {payload?.body}
          </Text>
        </View>
        <TouchableOpacity
          onPress={dismiss}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Dismiss notification"
        >
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {showActions && (
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.doneBtn, { backgroundColor: colors.primary }]}
            onPress={handleDone}
            activeOpacity={0.8}
          >
            <Ionicons name="checkmark-circle-outline" size={15} color="#fff" />
            <Text style={styles.doneBtnText}>Mark Done</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border }]}
            onPress={handleSnooze}
            activeOpacity={0.8}
          >
            <Ionicons name="time-outline" size={15} color={colors.text} />
            <Text style={[styles.snoozeBtnText, { color: colors.text }]}>
              Snooze {SNOOZE_MINUTES}m
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 12,
    right: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  body:  { fontSize: 12, lineHeight: 16 },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 2,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
  },
  doneBtn: {},
  doneBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 12,
  },
  snoozeBtnText: {
    fontWeight: '600',
    fontSize: 12,
  },
});

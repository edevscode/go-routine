import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PERIODS, type Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import ConfirmModal from './ConfirmModal';
import ActionSheetModal from './ActionSheetModal';

interface Props {
  routine: Routine;
  isFirst: boolean;
  isLast: boolean;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  menuOpen: boolean;
  onMenuOpen: (id: string) => void;
  onMenuClose: () => void;
}

function fmtHM(h: number, m: number): string {
  const hh = h % 12 || 12;
  return `${hh}:${m.toString().padStart(2, '0')}`;
}
function fmtAmPm(h: number): string { return h < 12 ? 'AM' : 'PM'; }

const TimelineItem = React.memo(function TimelineItem({
  routine,
  isFirst,
  isLast,
  onToggle,
  onEdit,
  onDelete,
  menuOpen,
  onMenuOpen,
  onMenuClose,
}: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const scaleAnim   = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(routine.completed ? 0.6 : 1)).current;
  const checkScale  = useRef(new Animated.Value(routine.completed ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(checkScale, {
      toValue: routine.completed ? 1 : 0,
      useNativeDriver: true,
      tension: 280,
      friction: 8,
    }).start();
    Animated.timing(opacityAnim, {
      toValue: routine.completed ? 0.6 : 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [routine.completed]); // eslint-disable-line react-hooks/exhaustive-deps

  const period    = PERIODS.find((p) => p.key === routine.period);
  const dotColor  = routine.completed ? colors.primary : colors.border;
  const lineColor = routine.completed ? colors.primary : colors.border;
  const dotSize   = s(routine.completed ? 18 : 14);
  const sub       = period ? `${period.label} routine` : 'Daily routine';

  function handleToggle() {
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.97, duration: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, tension: 260, friction: 9 }),
    ]).start();
    onToggle(routine.id);
  }

  function handleDeleteConfirm() {
    setShowDeleteModal(false);
    Animated.parallel([
      Animated.timing(scaleAnim,   { toValue: 0.9, duration: 150, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 0,   duration: 200, useNativeDriver: true }),
    ]).start(() => onDelete(routine.id));
  }

  return (
    <>
      <ActionSheetModal
        visible={menuOpen}
        title={routine.text}
        onClose={onMenuClose}
        onEdit={() => onEdit(routine.id)}
        onDelete={() => setShowDeleteModal(true)}
      />

      <ConfirmModal
        visible={showDeleteModal}
        title="Delete Routine"
        description={`Delete "${routine.text}" and all its completion history? This can't be undone.`}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
      />

      {/* ── Timeline Row ─────────────────────────────────────────── */}
      <Animated.View style={[styles.row, { transform: [{ scale: scaleAnim }], opacity: opacityAnim }]}>

        {/* Left: connecting lines */}
        <View style={styles.timelineCol}>
          <View style={[styles.line, { backgroundColor: isFirst ? 'transparent' : lineColor }]} />
          <View style={[styles.line, { backgroundColor: isLast  ? 'transparent' : lineColor }]} />
        </View>

        {/* Right: card */}
        <View style={[styles.cardWrap, { paddingBottom: isLast ? 0 : Spacing.sm }]}>
          <View style={[styles.card, { backgroundColor: colors.surface }]}>

            {/* Dot */}
            <View style={[styles.dot, { width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: dotColor }]} />

            {/* Time */}
            <View style={styles.timeCol}>
              {routine.startTime ? (
                <>
                  <Text style={[styles.timeMain, { color: routine.completed ? colors.textMuted : colors.textSecondary, fontSize: s(FontSize.sm) }]}>
                    {fmtHM(routine.startTime.hour, routine.startTime.minute)}
                  </Text>
                  <Text style={[styles.timeAmPm, { color: colors.textMuted, fontSize: s(FontSize.xs - 1) }]}>
                    {fmtAmPm(routine.startTime.hour)}
                  </Text>
                </>
              ) : (
                <Text style={[styles.timeDash, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>—</Text>
              )}
            </View>

            {/* Name + subtitle */}
            <View style={styles.content}>
              <Text
                style={[
                  styles.title,
                  {
                    color: routine.completed ? colors.textMuted : colors.text,
                    textDecorationLine: routine.completed ? 'line-through' : 'none',
                    fontSize: s(FontSize.base),
                  },
                ]}
                numberOfLines={2}
              >
                {routine.text}
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
                {sub}{routine.startTime && routine.alarmEnabled === false ? ' • No alarm' : ''}
              </Text>
            </View>

            {/* ⋮ menu button */}
            <TouchableOpacity
              onPress={() => onMenuOpen(routine.id)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.menuBtn}
            >
              <Ionicons name="ellipsis-vertical" size={s(16)} color={colors.textMuted} />
            </TouchableOpacity>

            {/* Checkbox */}
            <TouchableOpacity
              onPress={handleToggle}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
            >
              <Animated.View
                style={[
                  styles.checkbox,
                  {
                    width: s(28),
                    height: s(28),
                    borderRadius: s(Radius.xs + 2),
                    backgroundColor: routine.completed ? colors.primary : 'transparent',
                    borderColor: routine.completed ? colors.primary : colors.border,
                  },
                ]}
              >
                <Animated.View style={{ transform: [{ scale: checkScale }] }}>
                  <Ionicons name="checkmark" size={s(16)} color="#fff" />
                </Animated.View>
              </Animated.View>
            </TouchableOpacity>

          </View>
        </View>
      </Animated.View>
    </>
  );
});

export default TimelineItem;

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  timelineCol: { width: 24, alignItems: 'center' },
  line: { flex: 1, width: 2 },
  dot: { flexShrink: 0 },
  cardWrap: { flex: 1, paddingLeft: Spacing.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  timeCol: { width: 46, alignItems: 'flex-end' },
  timeMain: { fontWeight: '600', lineHeight: 18 },
  timeAmPm: { fontWeight: '500', lineHeight: 14 },
  timeDash: { fontWeight: '400' },
  content: { flex: 1 },
  title: { fontWeight: '700', lineHeight: 20, letterSpacing: -0.1 },
  sub: { fontWeight: '400', marginTop: 2 },
  menuBtn: { padding: 4 },
  checkbox: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

import React, { useRef, useState } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PERIODS, type Routine } from '../types/routine';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  routine: Routine;
  isFirst: boolean;
  isLast: boolean;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  menuOpen: boolean;
  onMenuOpen: () => void;
  onMenuClose: () => void;
}

function fmtHM(h: number, m: number): string {
  const hh = h % 12 || 12;
  return `${hh}:${m.toString().padStart(2, '0')}`;
}
function fmtAmPm(h: number): string { return h < 12 ? 'AM' : 'PM'; }

export default function TimelineItem({ routine, isFirst, isLast, onToggle, onEdit, onDelete, menuOpen, onMenuOpen, onMenuClose }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const scaleAnim   = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const checkScale  = useRef(new Animated.Value(routine.completed ? 1 : 0)).current;

  const period   = PERIODS.find((p) => p.key === routine.period);
  const dotColor = routine.completed ? colors.primary : colors.border;
  const lineColor = routine.completed ? colors.primary : colors.border;
  const dotSize  = s(routine.completed ? 18 : 14);
  const sub      = period ? `${period.label} routine` : 'Daily routine';

  function handleToggle() {
    const willComplete = !routine.completed;
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.97, duration: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, tension: 260, friction: 9 }),
    ]).start();
    Animated.spring(checkScale, { toValue: willComplete ? 1 : 0, useNativeDriver: true, tension: 280, friction: 8 }).start();
    Animated.timing(opacityAnim, { toValue: willComplete ? 0.6 : 1, duration: 200, useNativeDriver: true }).start();
    onToggle(routine.id);
  }

  function handleEdit() {
    onMenuClose();
    onEdit(routine.id);
  }

  function requestDelete() {
    onMenuClose();
    setShowDeleteModal(true);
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
      {/* ── Delete Confirmation Modal ─────────────────────────────── */}
      <Modal
        visible={showDeleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteModal(false)}
        statusBarTranslucent
      >
        <View style={styles.overlay}>
          <TouchableWithoutFeedback onPress={() => setShowDeleteModal(false)}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>

          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalIconWrap}>
              <View style={styles.modalIconBg}>
                <Ionicons name="trash-outline" size={s(28)} color="#EF4444" />
              </View>
            </View>

            <Text style={[styles.modalTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
              Delete Routine
            </Text>

            <View style={[styles.routinePill, { backgroundColor: colors.primaryLight }]}>
              <Ionicons
                name={(period?.icon ?? 'list-outline') as keyof typeof Ionicons.glyphMap}
                size={s(13)}
                color={colors.primary}
              />
              <Text style={[styles.routinePillText, { color: colors.primary, fontSize: s(FontSize.sm) }]} numberOfLines={1}>
                {routine.text}
              </Text>
            </View>

            <Text style={[styles.modalDesc, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              This will permanently remove this routine and all its completion history. This action cannot be undone.
            </Text>

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                onPress={() => setShowDeleteModal(false)}
                activeOpacity={0.75}
              >
                <Text style={[styles.cancelBtnText, { color: colors.text, fontSize: s(FontSize.base) }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={handleDeleteConfirm}
                activeOpacity={0.85}
              >
                <Ionicons name="trash-outline" size={s(16)} color="#fff" />
                <Text style={[styles.deleteBtnText, { fontSize: s(FontSize.base) }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Timeline Row ─────────────────────────────────────────── */}
      <Animated.View style={[styles.row, { transform: [{ scale: scaleAnim }], opacity: opacityAnim, zIndex: menuOpen ? 20 : 1 }]}>

        {/* Left: connecting lines only — dot moved inside the card */}
        <View style={styles.timelineCol}>
          <View style={[styles.line, { backgroundColor: isFirst ? 'transparent' : lineColor }]} />
          <View style={[styles.line, { backgroundColor: isLast  ? 'transparent' : lineColor }]} />
        </View>

        {/* Right: card */}
        <View style={[styles.cardWrap, { paddingBottom: isLast ? 0 : Spacing.sm }]}>
          <View style={[styles.card, { backgroundColor: colors.surface }]}>

            {/* Backdrop closes ⋮ dropdown on outside tap */}
            {menuOpen && (
              <TouchableWithoutFeedback onPress={onMenuClose}>
                <View style={StyleSheet.absoluteFill} />
              </TouchableWithoutFeedback>
            )}

            {/* Dot — now inside the card */}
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
                {sub}
              </Text>
            </View>

            {/* ⋮ menu */}
            <View style={styles.menuWrap}>
              <TouchableOpacity
                onPress={() => menuOpen ? onMenuClose() : onMenuOpen()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="ellipsis-vertical" size={s(16)} color={colors.textMuted} />
              </TouchableOpacity>

              {menuOpen && (
                <View style={[styles.dropdown, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <TouchableOpacity style={styles.dropdownItem} onPress={handleEdit} activeOpacity={0.7}>
                    <Ionicons name="pencil-outline" size={s(14)} color={colors.text} />
                    <Text style={[styles.dropdownLabel, { color: colors.text, fontSize: s(FontSize.sm) }]}>Edit</Text>
                  </TouchableOpacity>
                  <View style={[styles.dropdownDivider, { backgroundColor: colors.border }]} />
                  <TouchableOpacity style={styles.dropdownItem} onPress={requestDelete} activeOpacity={0.7}>
                    <Ionicons name="trash-outline" size={s(14)} color="#EF4444" />
                    <Text style={[styles.dropdownLabel, { color: '#EF4444', fontSize: s(FontSize.sm) }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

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
}

const styles = StyleSheet.create({
  /* ── Delete modal ── */
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  modalCard: {
    width: '100%',
    borderRadius: 24,
    paddingHorizontal: Spacing.lg + 4,
    paddingBottom: Spacing.lg + 4,
    paddingTop: Spacing.lg,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.25,
    shadowRadius: 40,
    elevation: 24,
    gap: Spacing.sm,
  },
  modalIconWrap: { marginBottom: Spacing.xs },
  modalIconBg: {
    width: 68, height: 68, borderRadius: 34,
    backgroundColor: '#FEE2E2',
    alignItems: 'center', justifyContent: 'center',
  },
  modalTitle: { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  routinePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 99, paddingHorizontal: 14, paddingVertical: 6,
    maxWidth: '90%',
  },
  routinePillText: { fontWeight: '700', flexShrink: 1 },
  modalDesc: {
    textAlign: 'center', lineHeight: 22, fontWeight: '400',
    marginTop: Spacing.xs, marginBottom: Spacing.sm, opacity: 0.8,
  },
  btnRow: { flexDirection: 'row', gap: Spacing.sm, width: '100%', marginTop: Spacing.xs },
  cancelBtn: {
    flex: 1, borderRadius: Radius.lg, borderWidth: 1.5,
    paddingVertical: 14, alignItems: 'center',
  },
  cancelBtnText: { fontWeight: '700' },
  deleteBtn: {
    flex: 1, borderRadius: Radius.lg,
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  deleteBtnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.2 },

  /* ── Timeline row ── */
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

  /* ⋮ dropdown */
  menuWrap: { position: 'relative', zIndex: 10 },
  dropdown: {
    position: 'absolute',
    right: 0, top: 24,
    width: 130,
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 12,
    zIndex: 20,
  },
  dropdownItem: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 2,
  },
  dropdownLabel: { fontWeight: '600' },
  dropdownDivider: { height: 1 },

  checkbox: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

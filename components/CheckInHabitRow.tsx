import React, { useEffect, useRef, useState } from 'react';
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
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type CheckIn } from '../types/checkin';

interface Props {
  checkIn: CheckIn;
  weekDates: Date[];
  todayStr: string;
  onCheckIn: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  menuOpen: boolean;
  onMenuOpen: () => void;
  onMenuClose: () => void;
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getStreak(history: string[], todayStr: string): number {
  const set = new Set(history);
  let streak = 0;
  const d = new Date(todayStr + 'T00:00:00');
  while (set.has(toDateStr(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// ── Today's dot — has its own checkmark spring animation ─────────────────────
interface DotProps {
  isDone: boolean;
  isToday: boolean;
  isFuture: boolean;
  color: string;
  borderColor: string;
  size: number;
  onPress?: () => void;
}

function TodayDot({ isDone, isToday, isFuture, color, borderColor, size, onPress }: DotProps) {
  const checkScale = useRef(new Animated.Value(isDone ? 1 : 0)).current;
  const dotScale   = useRef(new Animated.Value(1)).current;
  const prevDone   = useRef(isDone);

  useEffect(() => {
    if (isDone && !prevDone.current) {
      // New completion — spring the checkmark in + briefly scale the dot
      Animated.parallel([
        Animated.spring(checkScale, { toValue: 1, useNativeDriver: true, tension: 320, friction: 6 }),
        Animated.sequence([
          Animated.spring(dotScale, { toValue: 1.18, useNativeDriver: true, tension: 400, friction: 5 }),
          Animated.spring(dotScale, { toValue: 1,    useNativeDriver: true, tension: 300, friction: 8 }),
        ]),
      ]).start();
    } else if (!isDone && prevDone.current) {
      checkScale.setValue(0);
      dotScale.setValue(1);
    }
    prevDone.current = isDone;
  }, [isDone]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <TouchableOpacity
      onPress={isToday && !isDone ? onPress : undefined}
      disabled={isFuture || (isToday && isDone) || !isToday}
      activeOpacity={0.7}
    >
      <Animated.View
        style={[
          styles.dayCircle,
          {
            width:           size,
            height:          size,
            borderRadius:    size / 2,
            borderWidth:     2,
            borderColor:     isDone ? color : borderColor,
            backgroundColor: isDone ? (isToday ? 'transparent' : color) : 'transparent',
            transform:       [{ scale: dotScale }],
          },
        ]}
      >
        <Animated.View style={{ transform: [{ scale: checkScale }] }}>
          <Ionicons name="checkmark" size={size * 0.47} color={isToday ? color : '#fff'} />
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export default function CheckInHabitRow({ checkIn, weekDates, todayStr, onCheckIn, onEdit, onDelete, menuOpen, onMenuOpen, onMenuClose }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const history   = checkIn.completionHistory;
  const streak    = getStreak(history, todayStr);
  const todayDone = checkIn.todayCount >= checkIn.targetCount;

  // Animations
  const btnScale    = useRef(new Animated.Value(1)).current;
  const countScale  = useRef(new Animated.Value(1)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const ringScale   = useRef(new Animated.Value(0.8)).current;
  const prevCount   = useRef(checkIn.todayCount);

  // React to count increments
  useEffect(() => {
    if (checkIn.todayCount === prevCount.current) return;
    prevCount.current = checkIn.todayCount;

    // Count text bounce
    Animated.sequence([
      Animated.spring(countScale, { toValue: 1.35, useNativeDriver: true, tension: 400, friction: 5 }),
      Animated.spring(countScale, { toValue: 1,    useNativeDriver: true, tension: 260, friction: 8 }),
    ]).start();

    // On completion: fire a single pulse ring from the icon
    if (checkIn.todayCount >= checkIn.targetCount) {
      ringOpacity.setValue(0.7);
      ringScale.setValue(0.85);
      Animated.parallel([
        Animated.timing(ringOpacity, { toValue: 0,   duration: 680, useNativeDriver: true }),
        Animated.timing(ringScale,   { toValue: 2.1, duration: 680, useNativeDriver: true }),
      ]).start();
    }
  }, [checkIn.todayCount]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleCheckIn() {
    // Button spring press
    Animated.sequence([
      Animated.timing(btnScale, { toValue: 0.87, duration: 75, useNativeDriver: true }),
      Animated.spring(btnScale, { toValue: 1,    useNativeDriver: true, tension: 380, friction: 6 }),
    ]).start();
    onCheckIn(checkIn.id);
  }

  function handleEdit() {
    onMenuClose();
    onEdit(checkIn.id);
  }

  function requestDelete() {
    onMenuClose();
    setShowDeleteModal(true);
  }

  function handleDeleteConfirm() {
    setShowDeleteModal(false);
    onDelete(checkIn.id);
  }

  return (
    <>
      {/* ── Delete Confirmation Modal ─────────────────────────────────── */}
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
            <View style={styles.iconWrap}>
              <View style={styles.iconBg}>
                <Ionicons name="trash-outline" size={s(28)} color="#EF4444" />
              </View>
            </View>
            <Text style={[styles.modalTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
              Delete Habit
            </Text>
            <View style={[styles.habitPill, { backgroundColor: checkIn.bgColor }]}>
              <Ionicons name={checkIn.icon as keyof typeof Ionicons.glyphMap} size={s(13)} color={checkIn.color} />
              <Text style={[styles.habitPillText, { color: checkIn.color, fontSize: s(FontSize.sm) }]}>
                {checkIn.name}
              </Text>
            </View>
            <Text style={[styles.modalDesc, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              This will permanently remove this habit and all its check-in history. This action cannot be undone.
            </Text>
            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                onPress={() => setShowDeleteModal(false)}
                activeOpacity={0.75}
              >
                <Text style={[styles.cancelBtnText, { color: colors.text, fontSize: s(FontSize.base) }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteConfirm} activeOpacity={0.85}>
                <Ionicons name="trash-outline" size={s(16)} color="#fff" />
                <Text style={[styles.deleteBtnText, { fontSize: s(FontSize.base) }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Habit Row Card ───────────────────────────────────────────── */}
      <View style={[styles.card, { backgroundColor: colors.surface, zIndex: menuOpen ? 20 : 1 }]}>

        {menuOpen && (
          <TouchableWithoutFeedback onPress={onMenuClose}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>
        )}

        {/* ── Top row ── */}
        <View style={styles.topRow}>

          {/* Icon circle + completion pulse ring */}
          <View style={styles.iconWrapper}>
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  width:       s(44),
                  height:      s(44),
                  borderRadius: s(22),
                  borderColor: checkIn.color,
                  opacity:     ringOpacity,
                  transform:   [{ scale: ringScale }],
                },
              ]}
              pointerEvents="none"
            />
            <View style={[
              styles.iconCircle,
              { backgroundColor: checkIn.bgColor, width: s(44), height: s(44), borderRadius: s(22) },
            ]}>
              <Ionicons name={checkIn.icon as keyof typeof Ionicons.glyphMap} size={s(22)} color={checkIn.color} />
            </View>
          </View>

          <View style={styles.nameCol}>
            <Text style={[styles.habitName, { color: colors.text, fontSize: s(FontSize.base) }]} numberOfLines={1}>
              {checkIn.name}
            </Text>
            {streak > 0 ? (
              <View style={styles.streakRow}>
                <Ionicons name="flame" size={s(12)} color="#EF4444" />
                <Text style={[styles.streakText, { fontSize: s(FontSize.xs) }]}>{streak} DAY STREAK</Text>
              </View>
            ) : (
              <View style={styles.streakRow}>
                <Ionicons name="star-outline" size={s(12)} color={colors.textMuted} />
                <Text style={[styles.noStreakText, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>START STREAK</Text>
              </View>
            )}
          </View>

          {/* ⋮ + dropdown */}
          <View style={styles.menuWrap}>
            <TouchableOpacity onPress={() => menuOpen ? onMenuClose() : onMenuOpen()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="ellipsis-vertical" size={s(18)} color={colors.textMuted} />
            </TouchableOpacity>
            {menuOpen && (
              <View style={[styles.dropdown, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <TouchableOpacity style={styles.dropdownItem} onPress={handleEdit} activeOpacity={0.7}>
                  <Ionicons name="pencil-outline" size={s(15)} color={colors.text} />
                  <Text style={[styles.dropdownLabel, { color: colors.text, fontSize: s(FontSize.sm) }]}>Edit</Text>
                </TouchableOpacity>
                <View style={[styles.dropdownDivider, { backgroundColor: colors.border }]} />
                <TouchableOpacity style={styles.dropdownItem} onPress={requestDelete} activeOpacity={0.7}>
                  <Ionicons name="trash-outline" size={s(15)} color="#EF4444" />
                  <Text style={[styles.dropdownLabel, { color: '#EF4444', fontSize: s(FontSize.sm) }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>

        {/* ── Weekly dots ── */}
        <View style={styles.weekRow}>
          {weekDates.map((date, i) => {
            const ds       = toDateStr(date);
            const isToday  = ds === todayStr;
            const isFuture = date > new Date(todayStr + 'T23:59:59');
            const isDone   = isToday ? todayDone : history.includes(ds);

            return (
              <View key={i} style={styles.dayCol}>
                <Text style={[
                  styles.dayLabel,
                  {
                    color:      isToday ? checkIn.color : colors.textMuted,
                    fontSize:   s(FontSize.xs - 1),
                    fontWeight: isToday ? '700' : '400',
                  },
                ]}>
                  {DAY_LABELS[i]}
                </Text>
                <TodayDot
                  isDone={isDone}
                  isToday={isToday}
                  isFuture={isFuture}
                  color={checkIn.color}
                  borderColor={colors.border}
                  size={s(30)}
                  onPress={() => handleCheckIn()}
                />
              </View>
            );
          })}
        </View>

        {/* ── Today progress hint ── */}
        {!todayDone && (
          <View style={styles.progressHint}>
            <Animated.Text
              style={[
                styles.progressText,
                { color: colors.textMuted, fontSize: s(FontSize.xs), transform: [{ scale: countScale }] },
              ]}
            >
              {checkIn.todayCount}/{checkIn.targetCount}
              {checkIn.description ? ` ${checkIn.description}` : ''} today
            </Animated.Text>

            <Animated.View style={{ transform: [{ scale: btnScale }] }}>
              <TouchableOpacity
                style={[styles.quickLogBtn, { backgroundColor: checkIn.color + '18', borderColor: checkIn.color + '50' }]}
                onPress={handleCheckIn}
                activeOpacity={1}
              >
                <Ionicons name="add" size={s(13)} color={checkIn.color} />
                <Text style={[styles.quickLogText, { color: checkIn.color, fontSize: s(FontSize.xs) }]}>
                  CHECK IN
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        )}
      </View>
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
  iconWrap: { marginBottom: Spacing.xs },
  iconBg: {
    width: 68, height: 68, borderRadius: 34,
    backgroundColor: '#FEE2E2',
    alignItems: 'center', justifyContent: 'center',
  },
  modalTitle: { fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  habitPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 99, paddingHorizontal: 14, paddingVertical: 6,
  },
  habitPillText: { fontWeight: '700' },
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

  /* ── Habit row card ── */
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },

  /* Icon + pulse ring */
  iconWrapper: { position: 'relative', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  pulseRing: {
    position: 'absolute',
    borderWidth: 2.5,
    backgroundColor: 'transparent',
  },
  iconCircle: { alignItems: 'center', justifyContent: 'center' },

  nameCol: { flex: 1 },
  habitName: { fontWeight: '700', letterSpacing: -0.2 },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  streakText: { fontWeight: '700', color: '#EF4444', letterSpacing: 0.5 },
  noStreakText: { fontWeight: '600', letterSpacing: 0.5 },

  menuWrap: { position: 'relative', zIndex: 10 },
  dropdown: {
    position: 'absolute',
    right: 0, top: 26,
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

  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 6 },
  dayLabel: { textTransform: 'uppercase' },
  dayCircle: { alignItems: 'center', justifyContent: 'center' },

  progressHint: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: Spacing.sm, paddingTop: Spacing.sm,
    borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.05)',
  },
  progressText: { fontWeight: '500', flexShrink: 1 },
  quickLogBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    borderWidth: 1.5, borderRadius: 99,
    paddingHorizontal: Spacing.sm, paddingVertical: 4,
  },
  quickLogText: { fontWeight: '800', letterSpacing: 0.4 },
});

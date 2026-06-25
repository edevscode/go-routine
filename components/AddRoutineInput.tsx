import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { formatTime } from '../utils/notifications';

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (text: string, period?: RoutinePeriod, startTime?: RoutineTime) => void;
}

function roundToNextHour(): RoutineTime {
  return { hour: (new Date().getHours() + 1) % 24, minute: 0 };
}
function toDate(t: RoutineTime): Date {
  const d = new Date();
  d.setHours(t.hour, t.minute, 0, 0);
  return d;
}
function fromDate(d: Date): RoutineTime {
  return { hour: d.getHours(), minute: d.getMinutes() };
}
function derivePeriod(t: RoutineTime): RoutinePeriod {
  const h = t.hour;
  if (h >= 6 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  return 'night';
}

export default function AddRoutineInput({ visible, onClose, onAdd }: Props) {
  const { colors } = useColorScheme();
  const { height: screenH, s } = useScale();

  // Sheet height = 52% of screen, min 300, max 420
  const sheetH = Math.max(300, Math.min(420, screenH * 0.52));
  const slideY = useRef(new Animated.Value(sheetH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const [text, setText] = useState('');
  const [alarmTime, setAlarmTime] = useState<RoutineTime>(roundToNextHour());
  const [showPicker, setShowPicker] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      slideY.setValue(sheetH);
      Animated.parallel([
        Animated.spring(slideY, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start(() => inputRef.current?.focus());
    } else {
      Animated.parallel([
        Animated.timing(slideY, { toValue: sheetH, duration: 260, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  function handleAdd() {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAdd(trimmed, derivePeriod(alarmTime), alarmTime);
    setText('');
    setAlarmTime(roundToNextHour());
    Keyboard.dismiss();
    onClose();
  }

  function handleClose() {
    Keyboard.dismiss();
    onClose();
  }

  function onTimeChange(_: any, date?: Date) {
    setShowPicker(false);
    if (date) setAlarmTime(fromDate(date));
  }

  const period = derivePeriod(alarmTime);
  const p = PERIODS.find((x) => x.key === period)!;
  const canAdd = text.trim().length > 0;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={handleClose}>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
      </Animated.View>

      <KeyboardAvoidingView
        style={styles.kvWrapper}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              transform: [{ translateY: slideY }],
              maxHeight: sheetH,
            },
          ]}
        >
          {/* Handle */}
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingHorizontal: s(Spacing.md + 4) },
            ]}
          >
            {/* Title + close */}
            <View style={styles.titleRow}>
              <Text style={[styles.sheetTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                New Routine
              </Text>
              <TouchableOpacity
                onPress={handleClose}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt, width: s(30), height: s(30) }]}
              >
                <Ionicons name="close" size={s(16)} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Routine name */}
            <View style={[styles.inputWrap, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
              <TextInput
                ref={inputRef}
                style={[styles.input, { color: colors.text, fontSize: s(FontSize.md) }]}
                placeholder="What's your routine?"
                placeholderTextColor={colors.textMuted}
                value={text}
                onChangeText={setText}
                onSubmitEditing={handleAdd}
                returnKeyType="done"
                maxLength={100}
              />
            </View>

            {/* Alarm time */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
              ALARM TIME
            </Text>
            <TouchableOpacity
              style={[styles.alarmRow, { backgroundColor: colors.primaryLight }]}
              onPress={() => setShowPicker(true)}
              activeOpacity={0.75}
            >
              <View style={[styles.alarmIcon, { backgroundColor: colors.primary, width: s(38), height: s(38), borderRadius: s(Radius.md) }]}>
                <Ionicons name="alarm-outline" size={s(18)} color="#fff" />
              </View>
              <View style={styles.alarmTextCol}>
                <Text style={[styles.alarmLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                  Rings daily at
                </Text>
                <Text style={[styles.alarmValue, { color: colors.primary, fontSize: s(FontSize.lg) }]}>
                  {formatTime(alarmTime)}
                </Text>
              </View>
              <View style={[styles.periodPill, { backgroundColor: p.bg }]}>
                <Ionicons name={p.icon as any} size={s(12)} color={p.color} />
                <Text style={[styles.periodPillText, { color: p.color, fontSize: s(FontSize.xs) }]}>
                  {p.label}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={s(15)} color={colors.textMuted} />
            </TouchableOpacity>

            {/* Add button */}
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: canAdd ? colors.primary : colors.border, borderRadius: s(Radius.lg) }]}
              onPress={handleAdd}
              disabled={!canAdd}
              activeOpacity={0.85}
            >
              <Ionicons name="add-circle-outline" size={s(20)} color="#fff" />
              <Text style={[styles.addBtnText, { fontSize: s(FontSize.base) }]}>Add Routine</Text>
            </TouchableOpacity>

            <View style={{ height: Platform.OS === 'ios' ? 24 : 12 }} />
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>

      {showPicker && (
        <DateTimePicker
          value={toDate(alarmTime)}
          mode="time"
          is24Hour={false}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onTimeChange}
        />
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  kvWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingTop: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 20,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: Radius.full,
    alignSelf: 'center',
    marginBottom: Spacing.md,
  },
  scrollContent: {
    paddingBottom: Spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sheetTitle: { fontWeight: '700', letterSpacing: -0.5 },
  closeBtn: {
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 4,
    marginBottom: Spacing.md,
  },
  input: { fontWeight: '400' },
  sectionLabel: {
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: Spacing.sm,
  },
  alarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  alarmIcon: { alignItems: 'center', justifyContent: 'center' },
  alarmTextCol: { flex: 1 },
  alarmLabel: { fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  alarmValue: { fontWeight: '800', letterSpacing: -0.3, marginTop: 1 },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: Radius.full,
  },
  periodPillText: { fontWeight: '700' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 0.2 },
});

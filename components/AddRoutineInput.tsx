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

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface InitialValues {
  text: string;
  startTime?: RoutineTime;
  recurrenceDays?: number[];
  alarmEnabled?: boolean;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (
    text: string,
    period?: RoutinePeriod,
    startTime?: RoutineTime,
    recurrenceDays?: number[],
    alarmEnabled?: boolean,
  ) => void;
  editId?: string;
  initialValues?: InitialValues;
  onSave?: (
    id: string,
    text: string,
    period: RoutinePeriod,
    startTime: RoutineTime,
    recurrenceDays?: number[],
    alarmEnabled?: boolean,
  ) => void;
}

function roundToNextHour(): RoutineTime {
  return { hour: (new Date().getHours() + 1) % 24, minute: 0 };
}
function toDate(t: RoutineTime): Date {
  const d = new Date(); d.setHours(t.hour, t.minute, 0, 0); return d;
}
function fromDate(d: Date): RoutineTime {
  return { hour: d.getHours(), minute: d.getMinutes() };
}
function derivePeriod(t: RoutineTime): RoutinePeriod {
  const h = t.hour;
  if (h >= 6  && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  return 'night';
}

export default function AddRoutineInput({ visible, onClose, onAdd, editId, initialValues, onSave }: Props) {
  const { colors } = useColorScheme();
  const { height: screenH, s } = useScale();
  const isEdit = !!editId;

  const sheetH = Math.max(410, Math.min(590, screenH * 0.72));
  const slideY          = useRef(new Animated.Value(sheetH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const [text, setText]                     = useState('');
  const [alarmTime, setAlarmTime]           = useState<RoutineTime>(roundToNextHour());
  const [alarmEnabled, setAlarmEnabled]     = useState(true);
  const [showPicker, setShowPicker]         = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<'daily' | 'custom'>('daily');
  const [selectedDays, setSelectedDays]     = useState<number[]>([]);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      if (isEdit && initialValues) {
        setText(initialValues.text);
        setAlarmTime(initialValues.startTime ?? roundToNextHour());
        setAlarmEnabled(initialValues.alarmEnabled !== false);
        if (initialValues.recurrenceDays && initialValues.recurrenceDays.length > 0) {
          setRecurrenceType('custom');
          setSelectedDays(initialValues.recurrenceDays);
        } else {
          setRecurrenceType('daily');
          setSelectedDays([]);
        }
      } else {
        setText('');
        setAlarmTime(roundToNextHour());
        setAlarmEnabled(true);
        setRecurrenceType('daily');
        setSelectedDays([]);
      }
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
  }, [visible, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleDay(idx: number) {
    setSelectedDays((prev) =>
      prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx],
    );
  }

  function handleSubmit() {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (recurrenceType === 'custom' && selectedDays.length === 0) return;
    const period = derivePeriod(alarmTime);
    const recurrenceDays = recurrenceType === 'custom' && selectedDays.length > 0
      ? [...selectedDays].sort()
      : undefined;
    if (isEdit && editId && onSave) {
      onSave(editId, trimmed, period, alarmTime, recurrenceDays, alarmEnabled);
    } else {
      onAdd(trimmed, period, alarmTime, recurrenceDays, alarmEnabled);
    }
    setText('');
    setAlarmTime(roundToNextHour());
    setAlarmEnabled(true);
    setRecurrenceType('daily');
    setSelectedDays([]);
    Keyboard.dismiss();
    onClose();
  }

  function handleClose() { Keyboard.dismiss(); onClose(); }
  function onTimeChange(_: unknown, date?: Date) {
    if (Platform.OS !== 'ios') setShowPicker(false);
    if (date) setAlarmTime(fromDate(date));
  }

  const period    = derivePeriod(alarmTime);
  const p         = PERIODS.find((x) => x.key === period)!;
  const canSubmit = text.trim().length > 0 && (recurrenceType === 'daily' || selectedDays.length > 0);

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={handleClose}>
      <KeyboardAvoidingView style={styles.kvWrapper} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View style={[styles.sheet, { backgroundColor: colors.surface, transform: [{ translateY: slideY }], maxHeight: sheetH }]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scrollContent, { paddingHorizontal: s(Spacing.md + 4) }]}
          >
            {/* Title + close */}
            <View style={styles.titleRow}>
              <Text style={[styles.sheetTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
                {isEdit ? 'Edit Routine' : 'New Routine'}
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
                onSubmitEditing={handleSubmit}
                returnKeyType="done"
                maxLength={100}
              />
            </View>

            {/* Scheduled time */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
              SCHEDULED TIME
            </Text>
            <TouchableOpacity
              style={[styles.alarmRow, { backgroundColor: colors.primaryLight }]}
              onPress={() => setShowPicker(true)}
              activeOpacity={0.75}
            >
              <View style={[styles.alarmIcon, { backgroundColor: colors.primary, width: s(38), height: s(38), borderRadius: s(Radius.md) }]}>
                <Ionicons name={alarmEnabled ? 'alarm-outline' : 'time-outline'} size={s(18)} color="#fff" />
              </View>
              <View style={styles.alarmTextCol}>
                <Text style={[styles.alarmLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                  {alarmEnabled ? 'Alarm rings at' : 'Scheduled at'}
                </Text>
                <Text style={[styles.alarmValue, { color: colors.primary, fontSize: s(FontSize.lg) }]}>
                  {formatTime(alarmTime)}
                </Text>
              </View>
              <View style={[styles.periodPill, { backgroundColor: p.bg }]}>
                <Ionicons name={p.icon as keyof typeof Ionicons.glyphMap} size={s(12)} color={p.color} />
                <Text style={[styles.periodPillText, { color: p.color, fontSize: s(FontSize.xs) }]}>{p.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={s(15)} color={colors.textMuted} />
            </TouchableOpacity>

            {/* Optional Alarm Checkbox */}
            <TouchableOpacity
              style={[
                styles.alarmCheckRow,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: alarmEnabled ? colors.primary + '55' : colors.border,
                },
              ]}
              onPress={() => setAlarmEnabled((v) => !v)}
              activeOpacity={0.75}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    width: s(22),
                    height: s(22),
                    borderRadius: s(6),
                    borderColor: alarmEnabled ? colors.primary : colors.textMuted,
                    backgroundColor: alarmEnabled ? colors.primary : 'transparent',
                  },
                ]}
              >
                {alarmEnabled && <Ionicons name="checkmark" size={s(14)} color="#fff" />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.alarmCheckTitle, { color: colors.text, fontSize: s(FontSize.sm + 1) }]}>
                  Use Alarm
                </Text>
                <Text style={[styles.alarmCheckSub, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
                  {alarmEnabled
                    ? `Rings full-screen at ${formatTime(alarmTime)} until Snooze or Stop`
                    : 'No alarm — appears on your timeline only'}
                </Text>
              </View>
              <Ionicons
                name={alarmEnabled ? 'notifications' : 'notifications-off-outline'}
                size={s(18)}
                color={alarmEnabled ? colors.primary : colors.textMuted}
              />
            </TouchableOpacity>

            {/* Repeats */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>REPEATS</Text>
            <View style={[styles.segmentRow, { backgroundColor: colors.surfaceAlt }]}>
              {(['daily', 'custom'] as const).map((type) => {
                const active = recurrenceType === type;
                return (
                  <TouchableOpacity
                    key={type}
                    style={[styles.segmentBtn, active && { backgroundColor: colors.primary, shadowColor: colors.primary }]}
                    onPress={() => setRecurrenceType(type)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={type === 'daily' ? 'infinite-outline' : 'calendar-outline'}
                      size={s(14)}
                      color={active ? '#fff' : colors.textMuted}
                    />
                    <Text style={[styles.segmentLabel, { color: active ? '#fff' : colors.textMuted, fontSize: s(FontSize.sm) }]}>
                      {type === 'daily' ? 'Every Day' : 'Custom Days'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {recurrenceType === 'custom' && (
              <View style={styles.daysRow}>
                {DAY_LABELS.map((label, i) => {
                  const active = selectedDays.includes(i);
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[
                        styles.dayBtn,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceAlt,
                          borderColor:     active ? colors.primary : colors.border,
                          width: s(36), height: s(36), borderRadius: s(18),
                        },
                      ]}
                      onPress={() => toggleDay(i)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.dayBtnLabel, { color: active ? '#fff' : colors.textMuted, fontSize: s(FontSize.xs) }]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {recurrenceType === 'custom' && selectedDays.length === 0 && (
              <Text style={[styles.dayHint, { color: colors.danger ?? '#EF4444', fontSize: s(FontSize.xs) }]}>
                Select at least one day.
              </Text>
            )}

            {/* Submit */}
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: canSubmit ? colors.primary : colors.border, borderRadius: s(Radius.lg) }]}
              onPress={handleSubmit}
              disabled={!canSubmit}
              activeOpacity={0.85}
            >
              <Ionicons name={isEdit ? 'checkmark-circle-outline' : 'add-circle-outline'} size={s(20)} color="#fff" />
              <Text style={[styles.addBtnText, { fontSize: s(FontSize.base) }]}>
                {isEdit ? 'Save Changes' : 'Add Routine'}
              </Text>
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
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  kvWrapper: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    paddingTop: Spacing.sm,
    shadowColor: '#000', shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 20,
  },
  handle: { width: 36, height: 4, borderRadius: Radius.full, alignSelf: 'center', marginBottom: Spacing.md },
  scrollContent: { paddingBottom: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  sheetTitle: { fontWeight: '700', letterSpacing: -0.5 },
  closeBtn: { borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },

  inputWrap: { borderRadius: Radius.lg, borderWidth: 1.5, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 4, marginBottom: Spacing.md },
  input: { fontWeight: '400' },

  sectionLabel: { fontWeight: '700', letterSpacing: 1, marginBottom: Spacing.sm },

  alarmRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.sm },
  alarmIcon: { alignItems: 'center', justifyContent: 'center' },
  alarmTextCol: { flex: 1 },
  alarmLabel: { fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  alarmValue: { fontWeight: '800', letterSpacing: -0.3, marginTop: 1 },
  periodPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs + 1, borderRadius: Radius.full },
  periodPillText: { fontWeight: '700' },

  alarmCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 4,
    marginBottom: Spacing.md,
  },
  checkbox: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alarmCheckTitle: { fontWeight: '700' },
  alarmCheckSub: { fontWeight: '400', marginTop: 1 },

  segmentRow: { flexDirection: 'row', borderRadius: Radius.lg, padding: 4, gap: 4, marginBottom: Spacing.md },
  segmentBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: Radius.md, paddingVertical: Spacing.sm + 2,
    shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0, shadowRadius: 8, elevation: 0,
  },
  segmentLabel: { fontWeight: '700' },

  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm },
  dayBtn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  dayBtnLabel: { fontWeight: '700' },
  dayHint: { fontWeight: '500', marginBottom: Spacing.sm, marginTop: -Spacing.xs },

  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, marginTop: Spacing.sm },
  addBtnText: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 0.2 },
});

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { formatTime } from '../utils/notifications';

const SHEET_H = 380;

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
  const slideY = useRef(new Animated.Value(SHEET_H)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const [text, setText] = useState('');
  const [alarmTime, setAlarmTime] = useState<RoutineTime>(roundToNextHour());
  const [showPicker, setShowPicker] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideY, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start(() => inputRef.current?.focus());
    } else {
      Animated.parallel([
        Animated.timing(slideY, { toValue: SHEET_H, duration: 260, useNativeDriver: true }),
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
      {/* Backdrop */}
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
            { backgroundColor: colors.surface, transform: [{ translateY: slideY }] },
          ]}
        >
          {/* Handle */}
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          {/* Title + close */}
          <View style={styles.titleRow}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>New Routine</Text>
            <TouchableOpacity
              onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              <Ionicons name="close" size={17} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Routine name */}
          <View style={[styles.inputWrap, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <TextInput
              ref={inputRef}
              style={[styles.input, { color: colors.text }]}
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
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>ALARM TIME</Text>
          <TouchableOpacity
            style={[styles.alarmRow, { backgroundColor: colors.primaryLight }]}
            onPress={() => setShowPicker(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.alarmIcon, { backgroundColor: colors.primary }]}>
              <Ionicons name="alarm-outline" size={18} color="#fff" />
            </View>
            <View style={styles.alarmTextCol}>
              <Text style={[styles.alarmLabel, { color: colors.textMuted }]}>Rings daily at</Text>
              <Text style={[styles.alarmValue, { color: colors.primary }]}>{formatTime(alarmTime)}</Text>
            </View>
            {/* Period badge */}
            <View style={[styles.periodPill, { backgroundColor: p.bg }]}>
              <Ionicons name={p.icon as any} size={12} color={p.color} />
              <Text style={[styles.periodPillText, { color: p.color }]}>{p.label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Add button */}
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: canAdd ? colors.primary : colors.border }]}
            onPress={handleAdd}
            disabled={!canAdd}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle-outline" size={20} color="#fff" />
            <Text style={styles.addBtnText}>Add Routine</Text>
          </TouchableOpacity>

          <View style={{ height: Platform.OS === 'ios' ? 24 : 12 }} />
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
    paddingHorizontal: Spacing.md + 4,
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md + 4,
  },
  sheetTitle: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 4,
    marginBottom: Spacing.md + 4,
  },
  input: {
    fontSize: FontSize.md,
    fontWeight: '400',
  },
  sectionLabel: {
    fontSize: FontSize.xs,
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
  alarmIcon: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alarmTextCol: { flex: 1 },
  alarmLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  alarmValue: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginTop: 1,
  },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: Radius.full,
  },
  periodPillText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderRadius: Radius.lg,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.base,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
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

const { height: SCREEN_H } = Dimensions.get('window');
const SHEET_H = 420;

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (text: string, period?: RoutinePeriod, startTime?: RoutineTime, endTime?: RoutineTime) => void;
}

function roundToNextHour(): RoutineTime {
  const h = new Date().getHours() + 1;
  return { hour: h % 24, minute: 0 };
}
function addHour(t: RoutineTime): RoutineTime {
  return { hour: (t.hour + 1) % 24, minute: t.minute };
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

  const def = roundToNextHour();
  const [text, setText] = useState('');
  const [startTime, setStartTime] = useState<RoutineTime>(def);
  const [endTime, setEndTime] = useState<RoutineTime>(addHour(def));
  const [showPicker, setShowPicker] = useState<'start' | 'end' | null>(null);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideY, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start(() => inputRef.current?.focus());
    } else {
      Animated.parallel([
        Animated.timing(slideY, { toValue: SHEET_H, duration: 280, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  function handleAdd() {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAdd(trimmed, derivePeriod(startTime), startTime, endTime);
    setText('');
    const next = roundToNextHour();
    setStartTime(next);
    setEndTime(addHour(next));
    Keyboard.dismiss();
    onClose();
  }

  function handleClose() {
    Keyboard.dismiss();
    onClose();
  }

  function onTimeChange(_: any, date?: Date) {
    setShowPicker(null);
    if (!date) return;
    if (showPicker === 'start') {
      const t = fromDate(date);
      setStartTime(t);
      setEndTime(addHour(t));
    } else {
      setEndTime(fromDate(date));
    }
  }

  const period = derivePeriod(startTime);
  const p = PERIODS.find((x) => x.key === period)!;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={handleClose}>
      {/* Backdrop */}
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
      </Animated.View>

      {/* Bottom sheet */}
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

          {/* Title row */}
          <View style={styles.titleRow}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>New Routine</Text>
            <TouchableOpacity onPress={handleClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Text input */}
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

          {/* Time row */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>SET TIME</Text>
          <View style={styles.timeRow}>
            <TouchableOpacity
              style={[styles.timeBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => setShowPicker('start')}
              activeOpacity={0.75}
            >
              <View style={[styles.timeBtnDot, { backgroundColor: colors.primary }]} />
              <View>
                <Text style={[styles.timeBtnLabel, { color: colors.textMuted }]}>Starts</Text>
                <Text style={[styles.timeBtnValue, { color: colors.primary }]}>{formatTime(startTime)}</Text>
              </View>
            </TouchableOpacity>

            <View style={[styles.timeSep, { backgroundColor: colors.border }]} />

            <TouchableOpacity
              style={[styles.timeBtn, { backgroundColor: colors.dangerLight }]}
              onPress={() => setShowPicker('end')}
              activeOpacity={0.75}
            >
              <View style={[styles.timeBtnDot, { backgroundColor: colors.danger }]} />
              <View>
                <Text style={[styles.timeBtnLabel, { color: colors.textMuted }]}>Alarm</Text>
                <Text style={[styles.timeBtnValue, { color: colors.danger }]}>{formatTime(endTime)}</Text>
              </View>
            </TouchableOpacity>

            {/* Period indicator */}
            <View style={[styles.periodPill, { backgroundColor: p.bg }]}>
              <Ionicons name={p.icon as any} size={14} color={p.color} />
              <Text style={[styles.periodPillText, { color: p.color }]}>{p.label}</Text>
            </View>
          </View>

          {/* Add button */}
          <TouchableOpacity
            style={[
              styles.addBtn,
              { backgroundColor: text.trim() ? colors.primary : colors.border },
            ]}
            onPress={handleAdd}
            disabled={!text.trim()}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle-outline" size={20} color="#fff" />
            <Text style={styles.addBtnText}>Add Routine</Text>
          </TouchableOpacity>

          {/* Bottom safe area padding */}
          <View style={{ height: Platform.OS === 'ios' ? 24 : 12 }} />
        </Animated.View>
      </KeyboardAvoidingView>

      {/* Native time picker */}
      {showPicker && (
        <DateTimePicker
          value={toDate(showPicker === 'start' ? startTime : endTime)}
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
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  timeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.md,
  },
  timeBtnDot: {
    width: 8,
    height: 8,
    borderRadius: Radius.full,
  },
  timeBtnLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  timeBtnValue: {
    fontSize: FontSize.base,
    fontWeight: '700',
    marginTop: 1,
  },
  timeSep: {
    width: 1,
    height: 32,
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

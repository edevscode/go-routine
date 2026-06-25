import React, { useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Platform,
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

interface Props {
  onAdd: (text: string, period?: RoutinePeriod, startTime?: RoutineTime, endTime?: RoutineTime) => void;
}

function roundToNextHour(): RoutineTime {
  const now = new Date();
  const next = new Date(now);
  next.setMinutes(0, 0, 0);
  next.setHours(now.getHours() + 1);
  return { hour: next.getHours(), minute: 0 };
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

export default function AddRoutineInput({ onAdd }: Props) {
  const { colors } = useColorScheme();
  const defaultStart = roundToNextHour();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [startTime, setStartTime] = useState<RoutineTime>(defaultStart);
  const [endTime, setEndTime] = useState<RoutineTime>(addHour(defaultStart));
  const [showPicker, setShowPicker] = useState<'start' | 'end' | null>(null);
  const inputRef = useRef<TextInput>(null);
  const buttonScale = useRef(new Animated.Value(1)).current;

  function handleAdd() {
    const trimmed = text.trim();
    if (!trimmed) return;
    Animated.sequence([
      Animated.timing(buttonScale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
      Animated.spring(buttonScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();
    const period = derivePeriod(startTime);
    onAdd(trimmed, period, startTime, endTime);
    setText('');
    const next = roundToNextHour();
    setStartTime(next);
    setEndTime(addHour(next));
    Keyboard.dismiss();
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
  const periodConfig = PERIODS.find((p) => p.key === period)!;
  const pickerValue = showPicker === 'start' ? toDate(startTime) : toDate(endTime);

  return (
    <View style={styles.wrapper}>
      {/* Text input */}
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surface,
            borderColor: focused ? colors.primary : colors.border,
            shadowColor: focused ? colors.primary : colors.shadow,
          },
        ]}
      >
        <Ionicons
          name="add-circle-outline"
          size={22}
          color={focused ? colors.primary : colors.textMuted}
          style={styles.icon}
        />
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: colors.text }]}
          placeholder="Add a routine..."
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={handleAdd}
          returnKeyType="done"
          maxLength={120}
        />
      </View>

      {/* Always-visible time row */}
      <View style={[styles.timeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {/* Period label (auto-derived) */}
        <View style={[styles.periodPill, { backgroundColor: periodConfig.bg }]}>
          <Ionicons name={periodConfig.icon as any} size={13} color={periodConfig.color} />
          <Text style={[styles.periodPillText, { color: periodConfig.color }]}>{periodConfig.label}</Text>
        </View>

        <View style={styles.timeFields}>
          {/* Start time */}
          <TouchableOpacity
            style={[styles.timeField, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
            onPress={() => setShowPicker('start')}
            activeOpacity={0.75}
          >
            <Ionicons name="play-circle-outline" size={14} color={colors.primary} />
            <View>
              <Text style={[styles.timeFieldLabel, { color: colors.textMuted }]}>Starts</Text>
              <Text style={[styles.timeFieldValue, { color: colors.primary }]}>{formatTime(startTime)}</Text>
            </View>
          </TouchableOpacity>

          <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />

          {/* End time */}
          <TouchableOpacity
            style={[styles.timeField, { backgroundColor: '#FEF2F2', borderColor: colors.danger }]}
            onPress={() => setShowPicker('end')}
            activeOpacity={0.75}
          >
            <Ionicons name="alarm-outline" size={14} color={colors.danger} />
            <View>
              <Text style={[styles.timeFieldLabel, { color: colors.textMuted }]}>Alarm</Text>
              <Text style={[styles.timeFieldValue, { color: colors.danger }]}>{formatTime(endTime)}</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Add button */}
        <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
          <TouchableOpacity
            style={[
              styles.addButton,
              { backgroundColor: text.trim().length > 0 ? colors.primary : colors.border },
            ]}
            onPress={handleAdd}
            activeOpacity={0.85}
            disabled={text.trim().length === 0}
          >
            <Ionicons name="add" size={22} color="#fff" />
          </TouchableOpacity>
        </Animated.View>
      </View>

      {/* Native time picker */}
      {showPicker && (
        <DateTimePicker
          value={pickerValue}
          mode="time"
          is24Hour={false}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onTimeChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: Spacing.lg },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
    marginBottom: Spacing.sm,
  },
  icon: { marginRight: Spacing.sm },
  input: { flex: 1, fontSize: FontSize.base, fontWeight: '400', paddingVertical: Spacing.xs },
  timeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    elevation: 2,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    gap: 4,
  },
  periodPillText: { fontSize: FontSize.xs, fontWeight: '700' },
  timeFields: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  timeField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: Radius.md,
    borderWidth: 1.5,
  },
  timeFieldLabel: { fontSize: 9, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  timeFieldValue: { fontSize: FontSize.sm, fontWeight: '700' },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

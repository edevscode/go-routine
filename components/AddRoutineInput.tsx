import React, { useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Platform,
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
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, type RoutinePeriod, type RoutineTime } from '../types/routine';
import { formatTime } from '../utils/notifications';

interface Props {
  onAdd: (text: string, period?: RoutinePeriod, startTime?: RoutineTime, endTime?: RoutineTime) => void;
}

function toDate(t: RoutineTime): Date {
  const d = new Date();
  d.setHours(t.hour, t.minute, 0, 0);
  return d;
}

function fromDate(d: Date): RoutineTime {
  return { hour: d.getHours(), minute: d.getMinutes() };
}

export default function AddRoutineInput({ onAdd }: Props) {
  const { colors } = useColorScheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<RoutinePeriod | undefined>();
  const [startTime, setStartTime] = useState<RoutineTime | undefined>();
  const [endTime, setEndTime] = useState<RoutineTime | undefined>();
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
    onAdd(trimmed, selectedPeriod, startTime, endTime);
    setText('');
    setSelectedPeriod(undefined);
    setStartTime(undefined);
    setEndTime(undefined);
    Keyboard.dismiss();
  }

  function selectPeriod(key: RoutinePeriod) {
    const period = PERIODS.find((p) => p.key === key)!;
    if (selectedPeriod === key) {
      setSelectedPeriod(undefined);
      setStartTime(undefined);
      setEndTime(undefined);
    } else {
      setSelectedPeriod(key);
      setStartTime(period.defaultStart);
      setEndTime(period.defaultEnd);
    }
  }

  function onTimeChange(_: any, date?: Date) {
    setShowPicker(null);
    if (!date) return;
    if (showPicker === 'start') setStartTime(fromDate(date));
    else setEndTime(fromDate(date));
  }

  const pickerValue = showPicker === 'start'
    ? toDate(startTime ?? { hour: 8, minute: 0 })
    : toDate(endTime ?? { hour: 9, minute: 0 });

  return (
    <View style={styles.wrapper}>
      {/* Text input row */}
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
        {text.trim().length > 0 && (
          <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
            <TouchableOpacity
              style={[styles.addButton, { backgroundColor: colors.primary }]}
              onPress={handleAdd}
              activeOpacity={0.85}
            >
              <Text style={styles.addButtonText}>Add</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
      </View>

      {/* Period chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
        {PERIODS.map((p) => {
          const active = selectedPeriod === p.key;
          return (
            <TouchableOpacity
              key={p.key}
              style={[styles.periodChip, { backgroundColor: active ? p.color : colors.surfaceAlt, borderColor: active ? p.color : colors.border }]}
              onPress={() => selectPeriod(p.key)}
              activeOpacity={0.75}
            >
              <Ionicons name={p.icon as any} size={13} color={active ? '#fff' : colors.textSecondary} />
              <Text style={[styles.chipText, { color: active ? '#fff' : colors.textSecondary }]}>{p.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Time pickers */}
      {(startTime || endTime) && (
        <View style={[styles.timeRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
          <Ionicons name="notifications-outline" size={14} color={colors.primary} />
          <Text style={[styles.timeLabel, { color: colors.textSecondary }]}>Notify:</Text>

          <TouchableOpacity
            style={[styles.timeChip, { backgroundColor: colors.surface, borderColor: colors.primary }]}
            onPress={() => setShowPicker('start')}
          >
            <Ionicons name="play-circle-outline" size={13} color={colors.primary} />
            <Text style={[styles.timeChipText, { color: colors.primary }]}>
              {startTime ? formatTime(startTime) : 'Start'}
            </Text>
          </TouchableOpacity>

          <Ionicons name="arrow-forward" size={12} color={colors.textMuted} />

          <TouchableOpacity
            style={[styles.timeChip, { backgroundColor: colors.surface, borderColor: colors.danger }]}
            onPress={() => setShowPicker('end')}
          >
            <Ionicons name="alarm-outline" size={13} color={colors.danger} />
            <Text style={[styles.timeChipText, { color: colors.danger }]}>
              {endTime ? formatTime(endTime) : 'End'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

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
  addButton: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm - 1, marginLeft: Spacing.sm },
  addButtonText: { color: '#FFFFFF', fontSize: FontSize.sm, fontWeight: '700', letterSpacing: 0.3 },
  chipScroll: { flexGrow: 0, marginBottom: Spacing.sm },
  chipRow: { flexDirection: 'row', gap: Spacing.sm - 2, paddingHorizontal: 2 },
  periodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    gap: 4,
  },
  chipText: { fontSize: FontSize.xs, fontWeight: '600' },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm - 2,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
  },
  timeLabel: { fontSize: FontSize.xs, fontWeight: '600', marginRight: 2 },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    gap: 4,
  },
  timeChipText: { fontSize: FontSize.xs, fontWeight: '700' },
});

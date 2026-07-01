import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { CHECKIN_PRESETS } from '../types/checkin';

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface InitialValues {
  name: string;
  description: string;
  icon: string;
  color: string;
  bgColor: string;
  targetCount: number;
  recurrenceDays?: number[];
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onAdd: (name: string, description: string, icon: string, color: string, bgColor: string, targetCount: number, recurrenceDays?: number[]) => void;
  editId?: string;
  initialValues?: InitialValues;
  onSave?: (id: string, name: string, description: string, icon: string, color: string, bgColor: string, targetCount: number, recurrenceDays?: number[]) => void;
}

export default function AddCheckInModal({ visible, onClose, onAdd, editId, initialValues, onSave }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const isEdit = !!editId;

  const [name, setName]                     = useState('');
  const [description, setDesc]              = useState('');
  const [targetCount, setTarget]            = useState(1);
  const [presetIdx, setPresetIdx]           = useState(0);
  const [error, setError]                   = useState('');
  const [recurrenceType, setRecurrenceType] = useState<'daily' | 'custom'>('daily');
  const [selectedDays, setSelectedDays]     = useState<number[]>([]);

  useEffect(() => {
    if (!visible) return;
    if (isEdit && initialValues) {
      setName(initialValues.name);
      setDesc(initialValues.description);
      setTarget(initialValues.targetCount);
      const idx = CHECKIN_PRESETS.findIndex((p) => p.icon === initialValues.icon);
      setPresetIdx(idx >= 0 ? idx : 0);
      if (initialValues.recurrenceDays && initialValues.recurrenceDays.length > 0) {
        setRecurrenceType('custom');
        setSelectedDays(initialValues.recurrenceDays);
      } else {
        setRecurrenceType('daily');
        setSelectedDays([]);
      }
    } else {
      setName(''); setDesc(''); setTarget(1); setPresetIdx(0);
      setRecurrenceType('daily'); setSelectedDays([]);
    }
    setError('');
  }, [visible, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  const preset = CHECKIN_PRESETS[presetIdx];

  function toggleDay(idx: number) {
    setSelectedDays((prev) =>
      prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx],
    );
  }

  function handleClose() { onClose(); }

  function handleSubmit() {
    if (!name.trim()) { setError('Please enter a habit name.'); return; }
    if (recurrenceType === 'custom' && selectedDays.length === 0) {
      setError('Select at least one day for custom schedule.'); return;
    }
    const recurrenceDays = recurrenceType === 'custom' ? [...selectedDays].sort() : undefined;
    if (isEdit && editId && onSave) {
      onSave(editId, name.trim(), description.trim(), preset.icon, preset.color, preset.bgColor, targetCount, recurrenceDays);
    } else {
      onAdd(name.trim(), description.trim(), preset.icon, preset.color, preset.bgColor, targetCount, recurrenceDays);
    }
    onClose();
  }

  const canSubmit = name.trim().length > 0 && (recurrenceType === 'daily' || selectedDays.length > 0);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.root, { backgroundColor: colors.background }]}>

          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={s(24)} color={colors.textMuted} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.xl) }]}>
              {isEdit ? 'Edit Habit' : 'New Check-in Habit'}
            </Text>
            <View style={{ width: s(24) }} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">

            {/* Live preview */}
            <View style={[styles.preview, { backgroundColor: preset.bgColor }]}>
              <View style={[styles.previewIcon, { backgroundColor: preset.color + '28', width: s(60), height: s(60), borderRadius: s(30) }]}>
                <Ionicons name={preset.icon as keyof typeof Ionicons.glyphMap} size={s(28)} color={preset.color} />
              </View>
              <Text style={[styles.previewName, { color: preset.color, fontSize: s(FontSize.lg) }]}>
                {name || 'Habit name'}
              </Text>
              <Text style={[styles.previewSub, { color: preset.color + 'bb', fontSize: s(FontSize.sm) }]}>
                {targetCount} {description || 'times per day'}
              </Text>
            </View>

            <View style={styles.form}>

              {/* Name */}
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm) }]}>Habit Name</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
                <TextInput
                  style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                  placeholder="e.g. Hydration, Meditation, Reading…"
                  placeholderTextColor={colors.textMuted}
                  value={name}
                  onChangeText={(t) => { setName(t); setError(''); }}
                />
              </View>

              {/* Unit label */}
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm), marginTop: s(Spacing.md) }]}>Unit Label</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surfaceAlt }]}>
                <TextInput
                  style={[styles.input, { color: colors.text, fontSize: s(FontSize.base) }]}
                  placeholder="e.g. glasses, pages, minutes…"
                  placeholderTextColor={colors.textMuted}
                  value={description}
                  onChangeText={setDesc}
                />
              </View>

              {/* Daily target */}
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm), marginTop: s(Spacing.md) }]}>Daily Target</Text>
              <View style={styles.counter}>
                <TouchableOpacity style={[styles.counterBtn, { backgroundColor: colors.surfaceAlt }]} onPress={() => setTarget((v) => Math.max(1, v - 1))}>
                  <Ionicons name="remove" size={s(22)} color={colors.text} />
                </TouchableOpacity>
                <Text style={[styles.counterVal, { color: colors.text, fontSize: s(FontSize.xxl + 4) }]}>{targetCount}</Text>
                <TouchableOpacity style={[styles.counterBtn, { backgroundColor: colors.surfaceAlt }]} onPress={() => setTarget((v) => Math.min(99, v + 1))}>
                  <Ionicons name="add" size={s(22)} color={colors.text} />
                </TouchableOpacity>
              </View>

              {/* Icon & colour */}
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm), marginTop: s(Spacing.md) }]}>Icon & Colour</Text>
              <View style={styles.presets}>
                {CHECKIN_PRESETS.map((p, i) => (
                  <TouchableOpacity
                    key={p.icon}
                    style={[styles.presetBtn, { backgroundColor: p.bgColor, borderColor: presetIdx === i ? p.color : 'transparent', borderWidth: 2, width: s(52), height: s(52), borderRadius: s(26) }]}
                    onPress={() => setPresetIdx(i)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name={p.icon as keyof typeof Ionicons.glyphMap} size={s(22)} color={p.color} />
                  </TouchableOpacity>
                ))}
              </View>

              {/* Repeats */}
              <Text style={[styles.label, { color: colors.text, fontSize: s(FontSize.sm), marginTop: s(Spacing.md) }]}>Repeats</Text>
              <View style={[styles.segmentRow, { backgroundColor: colors.surfaceAlt }]}>
                {(['daily', 'custom'] as const).map((type) => {
                  const active = recurrenceType === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      style={[styles.segmentBtn, active && { backgroundColor: preset.color }]}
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
                        style={[styles.dayBtn, { backgroundColor: active ? preset.color : colors.surfaceAlt, borderColor: active ? preset.color : colors.border, width: s(40), height: s(40), borderRadius: s(20) }]}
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

              {!!error && (
                <Text style={[styles.error, { color: colors.danger ?? '#EF4444', fontSize: s(FontSize.xs) }]}>{error}</Text>
              )}

              {/* Submit */}
              <TouchableOpacity
                style={[styles.addBtn, { backgroundColor: canSubmit ? preset.color : colors.border }]}
                onPress={handleSubmit}
                activeOpacity={0.85}
              >
                <Text style={[styles.addBtnText, { fontSize: s(FontSize.md) }]}>
                  {isEdit ? 'Save Changes' : 'Add Habit'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.md },
  title: { fontWeight: '800', letterSpacing: -0.3 },
  preview: { margin: Spacing.lg, borderRadius: Radius.xl + 4, alignItems: 'center', paddingVertical: Spacing.xl, gap: Spacing.sm },
  previewIcon: { alignItems: 'center', justifyContent: 'center' },
  previewName: { fontWeight: '800', letterSpacing: -0.3 },
  previewSub: { fontWeight: '500' },
  form: { paddingHorizontal: Spacing.lg },
  label: { fontWeight: '700', marginBottom: Spacing.xs + 2 },
  inputRow: { borderRadius: Radius.md, paddingHorizontal: Spacing.md, minHeight: 50, justifyContent: 'center' },
  input: { fontWeight: '400' },
  counter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xl + 8, paddingVertical: Spacing.sm },
  counterBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  counterVal: { fontWeight: '800', minWidth: 60, textAlign: 'center', letterSpacing: -1 },
  presets: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  presetBtn: { alignItems: 'center', justifyContent: 'center' },
  segmentRow: { flexDirection: 'row', borderRadius: Radius.lg, padding: 4, gap: 4, marginBottom: Spacing.md },
  segmentBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: Radius.md, paddingVertical: Spacing.sm + 2 },
  segmentLabel: { fontWeight: '700' },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm },
  dayBtn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  dayBtnLabel: { fontWeight: '700' },
  error: { fontWeight: '500', marginTop: Spacing.sm },
  addBtn: { borderRadius: Radius.full, paddingVertical: Spacing.md + 4, alignItems: 'center', marginTop: Spacing.lg },
  addBtnText: { color: '#fff', fontWeight: '800', letterSpacing: 0.2 },
});

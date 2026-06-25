import React, { useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { PERIODS, RoutinePeriod } from '../types/routine';

interface Props {
  onAdd: (text: string, period?: RoutinePeriod) => void;
}

export default function AddRoutineInput({ onAdd }: Props) {
  const { colors } = useColorScheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<RoutinePeriod | undefined>();
  const inputRef = useRef<TextInput>(null);
  const buttonScale = useRef(new Animated.Value(1)).current;

  function handleAdd() {
    const trimmed = text.trim();
    if (!trimmed) return;

    Animated.sequence([
      Animated.timing(buttonScale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
      Animated.spring(buttonScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();

    onAdd(trimmed, selectedPeriod);
    setText('');
    setSelectedPeriod(undefined);
    Keyboard.dismiss();
  }

  return (
    <View style={styles.wrapper}>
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

      {/* Period selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.periodScroll}
        contentContainerStyle={styles.periodRow}
      >
        {PERIODS.map((p) => {
          const active = selectedPeriod === p.key;
          return (
            <TouchableOpacity
              key={p.key}
              style={[
                styles.periodChip,
                {
                  backgroundColor: active ? p.color : colors.surfaceAlt,
                  borderColor: active ? p.color : colors.border,
                },
              ]}
              onPress={() => setSelectedPeriod(active ? undefined : p.key)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={p.icon as any}
                size={13}
                color={active ? '#fff' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.periodChipText,
                  { color: active ? '#fff' : colors.textSecondary },
                ]}
              >
                {p.label}
              </Text>
              <Text
                style={[
                  styles.periodChipTime,
                  { color: active ? 'rgba(255,255,255,0.8)' : colors.textMuted },
                ]}
              >
                {p.time}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: Spacing.lg,
  },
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
  icon: {
    marginRight: Spacing.sm,
  },
  input: {
    flex: 1,
    fontSize: FontSize.base,
    fontWeight: '400',
    paddingVertical: Spacing.xs,
  },
  addButton: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm - 1,
    marginLeft: Spacing.sm,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: FontSize.sm,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  periodScroll: {
    flexGrow: 0,
  },
  periodRow: {
    flexDirection: 'row',
    gap: Spacing.sm - 2,
    paddingHorizontal: 2,
  },
  periodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    gap: 4,
  },
  periodChipText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  periodChipTime: {
    fontSize: FontSize.xs - 1,
    fontWeight: '400',
  },
});

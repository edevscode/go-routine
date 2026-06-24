import React, { useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  onAdd: (text: string) => void;
}

export default function AddRoutineInput({ onAdd }: Props) {
  const { colors } = useColorScheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const buttonScale = useRef(new Animated.Value(1)).current;

  function handleAdd() {
    const trimmed = text.trim();
    if (!trimmed) return;

    Animated.sequence([
      Animated.timing(buttonScale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
      Animated.spring(buttonScale, { toValue: 1, useNativeDriver: true, tension: 300, friction: 8 }),
    ]).start();

    onAdd(trimmed);
    setText('');
    Keyboard.dismiss();
  }

  return (
    <View
      style={[
        styles.container,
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
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    marginBottom: Spacing.lg,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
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
});

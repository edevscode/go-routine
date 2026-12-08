import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, TouchableWithoutFeedback, View } from 'react-native';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  visible: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmColor?: string;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

// Early-return wrapper avoids keeping dozens of hidden native Android <Modal>
// views mounted inside every routine & habit list row.
export default function ConfirmModal(props: Props) {
  if (!props.visible) return null;
  return <ConfirmModalContent {...props} />;
}

function ConfirmModalContent({
  title,
  description,
  confirmLabel = 'Delete',
  confirmColor = '#EF4444',
  cancelLabel = 'Cancel',
  onCancel,
  onConfirm,
}: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={onCancel}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>

        <View style={[styles.card, { backgroundColor: colors.surface, width: s(280, 0.9, 1) }]}>
          <View style={styles.textArea}>
            <Text style={[styles.title, { color: colors.text, fontSize: s(FontSize.md) }]}>{title}</Text>
            <Text style={[styles.desc, { color: colors.textSecondary, fontSize: s(FontSize.sm) }]}>{description}</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.btn} onPress={onCancel} activeOpacity={0.6}>
              <Text style={[styles.btnText, { color: colors.text, fontSize: s(FontSize.base) }]}>{cancelLabel}</Text>
            </TouchableOpacity>
            <View style={[styles.vDivider, { backgroundColor: colors.border }]} />
            <TouchableOpacity style={styles.btn} onPress={onConfirm} activeOpacity={0.6}>
              <Text style={[styles.btnText, { color: confirmColor, fontWeight: '700', fontSize: s(FontSize.base) }]}>
                {confirmLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
  },
  textArea: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: Spacing.xs,
  },
  title: { fontWeight: '700', textAlign: 'center', letterSpacing: -0.2 },
  desc: { textAlign: 'center', lineHeight: 19, fontWeight: '400' },
  divider: { height: StyleSheet.hairlineWidth },
  btnRow: { flexDirection: 'row', height: 46 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontWeight: '500' },
  vDivider: { width: StyleSheet.hairlineWidth },
});

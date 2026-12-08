import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

// Early-return wrapper prevents mounting dozens of hidden native Android <Modal>
// views (one per routine/habit row) that otherwise stall Fabric UI reconciliation.
export default function ActionSheetModal(props: Props) {
  if (!props.visible) return null;
  return <ActionSheetModalContent {...props} />;
}

function ActionSheetModalContent({
  title,
  onClose,
  onEdit,
  onDelete,
}: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, Spacing.md) + Spacing.sm,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Text
            style={[styles.title, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}
            numberOfLines={1}
          >
            {title}
          </Text>

          <TouchableOpacity
            style={[styles.actionRow, { borderBottomColor: colors.border }]}
            onPress={() => {
              onClose();
              // Defer opening the next native Modal by 1 frame so Android Fabric
              // dismisses this dialog cleanly without double-modal transition lag.
              requestAnimationFrame(onEdit);
            }}
            activeOpacity={0.7}
          >
            <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="pencil-outline" size={s(18)} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>
              Edit
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionRow, { borderBottomWidth: 0 }]}
            onPress={() => {
              onClose();
              requestAnimationFrame(onDelete);
            }}
            activeOpacity={0.7}
          >
            <View style={[styles.iconCircle, { backgroundColor: colors.dangerLight }]}>
              <Ionicons name="trash-outline" size={s(18)} color={colors.danger} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.danger, fontSize: s(FontSize.base) }]}>
              Delete
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.cancelBtn, { backgroundColor: colors.surfaceAlt }]}
            onPress={onClose}
            activeOpacity={0.7}
          >
            <Text style={[styles.cancelText, { color: colors.text, fontSize: s(FontSize.base) }]}>
              Cancel
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: Radius.full,
    alignSelf: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontWeight: '700',
  },
  cancelBtn: {
    marginTop: Spacing.sm,
    paddingVertical: Spacing.md,
    borderRadius: Radius.lg,
    alignItems: 'center',
  },
  cancelText: {
    fontWeight: '700',
  },
});

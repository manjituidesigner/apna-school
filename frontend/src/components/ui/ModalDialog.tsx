import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Button } from './Button';

interface ModalDialogProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  confirmDanger?: boolean;
  loading?: boolean;
}

export function ModalDialog({
  visible,
  title,
  subtitle,
  onClose,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  confirmDanger = false,
  loading = false,
}: ModalDialogProps) {
  const { theme } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.dialog,
            { backgroundColor: theme.surface, borderColor: theme.border },
            SHADOWS.elevated,
          ]}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{title}</Text>
              {subtitle ? (
                <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={theme.textMuted} />
            </Pressable>
          </View>

          {children ? <View style={styles.body}>{children}</View> : null}

          {onConfirm && confirmLabel ? (
            <View style={styles.footer}>
              <Button title={cancelLabel} variant="outline" onPress={onClose} />
              <Button
                title={confirmLabel}
                variant={confirmDanger ? 'danger' : 'primary'}
                onPress={onConfirm}
                loading={loading}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  dialog: {
    width: '100%',
    maxWidth: 460,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    gap: SPACING.sm,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});

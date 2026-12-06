import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
  footer?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  confirmDanger?: boolean;
  loading?: boolean;
  maxWidth?: number;
}

export function ModalDialog({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  confirmDanger = false,
  loading = false,
  maxWidth = 500,
}: ModalDialogProps) {
  const { theme } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeWrap} edges={['top', 'bottom']}>
        <View style={styles.backdrop}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: theme.surface, borderColor: theme.border, maxWidth },
              SHADOWS.elevated,
            ]}
          >
            <View style={[styles.header, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{title}</Text>
                {subtitle ? (
                  <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={8}>
                <X size={20} color={theme.textMuted} />
              </Pressable>
            </View>

            {children ? (
              <ScrollView
                style={styles.bodyScroll}
                contentContainerStyle={styles.body}
                showsVerticalScrollIndicator
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : null}

            {footer ? (
              <View style={[styles.footerWrap, { borderTopColor: theme.border }]}>{footer}</View>
            ) : onConfirm && confirmLabel ? (
              <View style={[styles.footer, { borderTopColor: theme.border }]}>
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
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeWrap: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.48)',
  },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.lg,
  },
  dialog: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
  },
  closeBtn: {
    padding: 4,
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
  },
  footerWrap: {
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
});

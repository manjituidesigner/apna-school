import React from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../theme/tokens';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
}

export function Input({ label, error, helperText, leftIcon, style, ...rest }: InputProps) {
  const { theme } = useTheme();

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: theme.surfaceMuted,
            borderColor: error ? theme.danger : theme.border,
          },
        ]}
      >
        {leftIcon ? <View style={styles.iconSlot}>{leftIcon}</View> : null}
        <TextInput
          style={[
            styles.input,
            TYPOGRAPHY.body,
            { color: theme.text },
            style,
          ]}
          placeholderTextColor={theme.textMuted}
          {...rest}
        />
      </View>
      {error ? (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.danger }]}>{error}</Text>
      ) : helperText ? (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  inputBox: {
    height: 48,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  iconSlot: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    height: '100%',
  },
});

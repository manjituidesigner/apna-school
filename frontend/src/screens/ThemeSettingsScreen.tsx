import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DEFAULT_THEME, RADIUS, SPACING, THEME_PRESETS, ThemeColors } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const EDITABLE_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: 'headerBg', label: 'Header Background Color', hint: '#2563EB' },
  { key: 'headerText', label: 'Header Font Color', hint: '#FFFFFF' },
  { key: 'buttonBg', label: 'Button Color', hint: '#2563EB' },
  { key: 'buttonText', label: 'Button Font Color', hint: '#FFFFFF' },
  { key: 'primary', label: 'Primary Accent Color', hint: '#2563EB' },
  { key: 'background', label: 'App Background Color', hint: '#F3F4F6' },
  { key: 'text', label: 'Main Font Color', hint: '#111827' },
];

export function ThemeSettingsScreen() {
  const { token } = useAuth();
  const { theme, applyTheme, saveSchoolTheme, resetTheme } = useTheme();
  const [draft, setDraft] = useState<ThemeColors>(theme);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSelectPreset(colors: Partial<ThemeColors>) {
    const next = { ...draft, ...colors };
    setDraft(next);
    applyTheme(next);
    setMessage(null);
    setError(null);
  }

  function handleChangeColor(key: keyof ThemeColors, value: string) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (/^#[0-9A-Fa-f]{6}$/.test(value)) {
      applyTheme(next);
    }
  }

  async function handleSave() {
    if (!token) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload: Partial<ThemeColors> = {};
      for (const field of EDITABLE_FIELDS) {
        payload[field.key] = draft[field.key];
      }
      payload.primaryDark = draft.primaryDark;
      payload.primaryLight = draft.primaryLight;
      await saveSchoolTheme(payload, token);
      setMessage('School brand theme saved! All users in your school will see this theme.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save theme (check 6-digit hex format like #2563EB)');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setDraft(DEFAULT_THEME);
    await resetTheme();
    if (token) {
      await saveSchoolTheme(DEFAULT_THEME, token).catch(() => {});
    }
    setMessage('Reset to default Apna School theme.');
  }

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.pageTitle, { color: theme.text }]}>School Brand Theme</Text>
      <Text style={[styles.pageSubtitle, { color: theme.textMuted }]}>
        Customize header, button, background, and font colors for your entire school app.
      </Text>

      {/* Live Preview */}
      <View
        style={[
          styles.previewCard,
          { backgroundColor: draft.surface, borderColor: theme.border },
        ]}
      >
        <View style={[styles.previewHeader, { backgroundColor: draft.headerBg }]}>
          <Text style={[styles.previewHeaderText, { color: draft.headerText }]}>
            Live Header Preview
          </Text>
        </View>
        <View style={styles.previewBody}>
          <Text style={[styles.previewFont, { color: draft.text }]}>
            Sample School Heading & Font Color
          </Text>
          <Pressable style={[styles.previewBtn, { backgroundColor: draft.buttonBg }]}>
            <Text style={[styles.previewBtnText, { color: draft.buttonText }]}>
              Sample Action Button
            </Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <View style={[styles.alertBox, { backgroundColor: theme.dangerLight }]}>
          <Text style={[styles.alertText, { color: theme.danger }]}>{error}</Text>
        </View>
      ) : null}
      {message ? (
        <View style={[styles.alertBox, { backgroundColor: theme.successLight }]}>
          <Text style={[styles.alertText, { color: theme.success }]}>{message}</Text>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Brand Presets</Text>
      <View style={styles.presetRow}>
        {THEME_PRESETS.map((preset) => (
          <Pressable
            key={preset.name}
            style={[
              styles.presetChip,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={() => handleSelectPreset(preset.colors)}
          >
            <View style={[styles.swatch, { backgroundColor: preset.colors.primary }]} />
            <Text style={[styles.presetText, { color: theme.text }]}>{preset.name}</Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Custom Hex Colors</Text>
        {EDITABLE_FIELDS.map((field) => (
          <View key={field.key} style={styles.fieldRow}>
            <View style={styles.fieldLabelRow}>
              <View style={[styles.miniSwatch, { backgroundColor: draft[field.key] }]} />
              <Text style={[styles.fieldLabel, { color: theme.text }]}>{field.label}</Text>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                },
              ]}
              value={draft[field.key]}
              onChangeText={(val) => handleChangeColor(field.key, val)}
              placeholder={field.hint}
              placeholderTextColor={theme.textMuted}
              autoCapitalize="characters"
            />
          </View>
        ))}

        <Pressable
          style={[styles.saveBtn, { backgroundColor: draft.buttonBg }]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={draft.buttonText} />
          ) : (
            <Text style={[styles.saveBtnText, { color: draft.buttonText }]}>
              Save School Theme
            </Text>
          )}
        </Pressable>

        <Pressable style={styles.resetBtn} onPress={handleReset}>
          <Text style={[styles.resetBtnText, { color: theme.textMuted }]}>Reset to Default</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, paddingBottom: 32 },
  pageTitle: { fontSize: 22, fontWeight: '800' },
  pageSubtitle: { fontSize: 13, marginTop: 4, marginBottom: SPACING.md },
  previewCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  previewHeader: { padding: SPACING.md },
  previewHeaderText: { fontSize: 15, fontWeight: '800' },
  previewBody: { padding: SPACING.md, gap: 12 },
  previewFont: { fontSize: 14, fontWeight: '600' },
  previewBtn: {
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBtnText: { fontSize: 14, fontWeight: '700' },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: SPACING.sm },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  presetText: { fontSize: 12, fontWeight: '700' },
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
  },
  fieldRow: { marginBottom: SPACING.sm },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  miniSwatch: { width: 16, height: 16, borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1' },
  fieldLabel: { fontSize: 13, fontWeight: '600' },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  saveBtn: {
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.sm,
  },
  saveBtnText: { fontSize: 15, fontWeight: '700' },
  resetBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  resetBtnText: { fontSize: 13, fontWeight: '600' },
  alertBox: { padding: SPACING.sm, borderRadius: RADIUS.sm, marginBottom: SPACING.sm },
  alertText: { fontSize: 13, fontWeight: '600' },
});

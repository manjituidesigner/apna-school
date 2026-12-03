import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { SchoolItem } from '../types/auth';

export function SchoolsScreen() {
  const { token } = useAuth();
  const [schools, setSchools] = useState<SchoolItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const loadSchools = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ schools: SchoolItem[] }>('/schools', {}, token);
      setSchools(res.schools);
    } catch (err: any) {
      setError(err?.message || 'Failed to load schools');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSchools();
  }, [loadSchools]);

  async function handleCreateSchool() {
    if (!name.trim() || !code.trim() || !adminFullName.trim() || !adminEmail.trim() || !adminPassword) {
      setError('All school and School Super Admin fields are required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        '/schools',
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            code: code.trim().toUpperCase(),
            adminFullName: adminFullName.trim(),
            adminEmail: adminEmail.trim(),
            adminPassword,
          }),
        },
        token
      );
      setName('');
      setCode('');
      setAdminFullName('');
      setAdminEmail('');
      setAdminPassword('');
      await loadSchools();
    } catch (err: any) {
      setError(err?.message || 'Could not create school');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.pageTitle}>Schools (Super Admin)</Text>
      <Text style={styles.pageSubtitle}>
        Onboard new schools and assign their School Super Admin.
      </Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Onboard New School</Text>
        <TextInput
          style={styles.input}
          placeholder="School Name"
          placeholderTextColor={COLORS.textMuted}
          value={name}
          onChangeText={setName}
        />
        <TextInput
          style={styles.input}
          placeholder="Unique School Code (e.g. SUNRISE01)"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="characters"
          value={code}
          onChangeText={setCode}
        />
        <TextInput
          style={styles.input}
          placeholder="School Super Admin Name"
          placeholderTextColor={COLORS.textMuted}
          value={adminFullName}
          onChangeText={setAdminFullName}
        />
        <TextInput
          style={styles.input}
          placeholder="School Super Admin Email"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          keyboardType="email-address"
          value={adminEmail}
          onChangeText={setAdminEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Initial Password"
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry
          value={adminPassword}
          onChangeText={setAdminPassword}
        />

        <Pressable style={styles.primaryBtn} onPress={handleCreateSchool} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Create School</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.listHeader}>Registered Schools ({schools.length})</Text>
      {loading ? (
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: 20 }} />
      ) : (
        schools.map((school) => (
          <View key={school.id} style={styles.schoolCard}>
            <View style={styles.schoolTop}>
              <Text style={styles.schoolName}>{school.name}</Text>
              <View style={styles.codePill}>
                <Text style={styles.codePillText}>{school.code}</Text>
              </View>
            </View>
            <Text style={styles.schoolMeta}>
              {school.total_users ?? 0} users • {school.is_active ? 'Active' : 'Suspended'}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, paddingBottom: 32 },
  pageTitle: { fontSize: 22, fontWeight: '800', color: COLORS.text },
  pageSubtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 4, marginBottom: SPACING.md },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.lg,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: SPACING.sm },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.background,
    marginBottom: SPACING.sm,
  },
  primaryBtn: {
    height: 48,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  listHeader: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.sm },
  schoolCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  schoolTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  schoolName: { fontSize: 15, fontWeight: '700', color: COLORS.text, flex: 1 },
  codePill: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  codePillText: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  schoolMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 6 },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});

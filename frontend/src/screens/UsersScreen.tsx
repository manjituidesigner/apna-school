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
import { SchoolRole, SchoolUserItem } from '../types/auth';

export function UsersScreen() {
  const { token, user, hasPermission } = useAuth();
  const [users, setUsers] = useState<SchoolUserItem[]>([]);
  const [roles, setRoles] = useState<SchoolRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedUserType, setSelectedUserType] = useState<'STAFF' | 'PARENT'>('STAFF');
  const [selectedRoleId, setSelectedRoleId] = useState<string | undefined>(undefined);

  const canManageUsers = hasPermission('users:manage');
  const isSchoolUser = user?.userType !== 'SUPER_ADMIN';

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const usersRes = await apiRequest<{ users: SchoolUserItem[] }>('/users', {}, token);
      setUsers(usersRes.users);

      if (isSchoolUser && hasPermission('roles:manage')) {
        const rolesRes = await apiRequest<{ roles: SchoolRole[] }>('/roles', {}, token);
        setRoles(rolesRes.roles);
        if (rolesRes.roles.length > 0 && !selectedRoleId) {
          setSelectedRoleId(rolesRes.roles[0].id);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [token, isSchoolUser, hasPermission, selectedRoleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateUser() {
    if (!fullName.trim() || !password) {
      setError('Full name and password are required');
      return;
    }
    if (!email.trim() && !phone.trim()) {
      setError('Provide at least email or phone');
      return;
    }
    if (selectedUserType === 'STAFF' && !selectedRoleId) {
      setError('Please select a role for staff');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        '/users',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            password,
            userType: selectedUserType,
            roleId: selectedUserType === 'STAFF' ? selectedRoleId : undefined,
          }),
        },
        token
      );
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not create user');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.pageTitle}>Staff & Parents</Text>
      <Text style={styles.pageSubtitle}>
        Assign custom roles to teachers, librarians, office admins, or add parents.
      </Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {canManageUsers && isSchoolUser ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Add New User</Text>
          <View style={styles.toggleRow}>
            {(['STAFF', 'PARENT'] as const).map((type) => (
              <Pressable
                key={type}
                style={[styles.toggleBtn, selectedUserType === type && styles.toggleBtnActive]}
                onPress={() => setSelectedUserType(type)}
              >
                <Text
                  style={[
                    styles.toggleText,
                    selectedUserType === type && styles.toggleTextActive,
                  ]}
                >
                  {type === 'STAFF' ? 'School Staff' : 'Parent'}
                </Text>
              </Pressable>
            ))}
          </View>

          {selectedUserType === 'STAFF' ? (
            <View style={styles.rolePickerWrap}>
              <Text style={styles.label}>Select Custom Role</Text>
              <View style={styles.roleChips}>
                {roles.map((r) => (
                  <Pressable
                    key={r.id}
                    style={[
                      styles.roleChip,
                      selectedRoleId === r.id && styles.roleChipActive,
                    ]}
                    onPress={() => setSelectedRoleId(r.id)}
                  >
                    <Text
                      style={[
                        styles.roleChipText,
                        selectedRoleId === r.id && styles.roleChipTextActive,
                      ]}
                    >
                      {r.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <TextInput
            style={styles.input}
            placeholder="Full Name"
            placeholderTextColor={COLORS.textMuted}
            value={fullName}
            onChangeText={setFullName}
          />
          <TextInput
            style={styles.input}
            placeholder="Phone Number"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
          <TextInput
            style={styles.input}
            placeholder="Email (optional)"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder="Password (min 6 chars)"
            placeholderTextColor={COLORS.textMuted}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <Pressable style={styles.primaryBtn} onPress={handleCreateUser} disabled={saving}>
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Create User</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.listHeader}>Directory ({users.length})</Text>
      {loading ? (
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: 20 }} />
      ) : (
        users.map((item) => (
          <View key={item.id} style={styles.userCard}>
            <View style={styles.userTop}>
              <Text style={styles.userName}>{item.full_name}</Text>
              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>{item.role_name}</Text>
              </View>
            </View>
            <Text style={styles.userMeta}>
              {[item.phone, item.email, item.school_name].filter(Boolean).join(' • ')}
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
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.sm,
  },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: RADIUS.sm, alignItems: 'center' },
  toggleBtnActive: { backgroundColor: COLORS.surface },
  toggleText: { fontSize: 13, fontWeight: '600', color: COLORS.textMuted },
  toggleTextActive: { color: COLORS.primary },
  rolePickerWrap: { marginBottom: SPACING.sm },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted, marginBottom: 6 },
  roleChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  roleChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  roleChipActive: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  roleChipText: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  roleChipTextActive: { color: COLORS.primaryDark },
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
  userCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  userTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userName: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  rolePill: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  rolePillText: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  userMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 6 },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});

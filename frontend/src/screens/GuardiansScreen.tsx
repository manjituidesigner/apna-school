import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  Clock,
  Download,
  Mail,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react-native';
import {
  Badge,
  BadgeTone,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  ModalDialog,
  Skeleton,
  StatCard,
  TableColumn,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

type ProfileTab = 'overview' | 'students' | 'account' | 'preferences' | 'pickups';

interface GuardianItem {
  id: string;
  full_name: string;
  mobile: string;
  alt_mobile: string | null;
  email: string | null;
  occupation: string | null;
  account_status: string;
  invitation_status: string;
  linked_students_count: number;
  linked_students_summary: string;
  updated_at: string;
}

const ACCOUNT_STATUS_FILTERS = ['ALL', 'NOT_ACTIVATED', 'ACTIVE', 'SUSPENDED'] as const;

function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
    case 'ACCEPTED':
      return 'success';
    case 'INVITED':
    case 'SENT':
    case 'PENDING':
      return 'warning';
    case 'SUSPENDED':
    case 'REVOKED':
    case 'EXPIRED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function GuardiansScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canCreate = isAdmin || hasPermission('guardians.create');
  const canUpdate = isAdmin || hasPermission('guardians.update');
  const canExport = isAdmin || hasPermission('guardians.export');
  const canRelManage = isAdmin || hasPermission('guardians.relationship.manage');
  const canInvite = isAdmin || hasPermission('guardians.invitation.create');
  const canSuspend = isAdmin || hasPermission('guardians.account.suspend');
  const canPrefs = isAdmin || hasPermission('guardians.preferences.manage');
  const canPickup = isAdmin || hasPermission('guardians.pickup.manage');

  const [searchQuery, setSearchQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');

  // Add Guardian Modal
  const [addOpen, setAddOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mobile, setMobile] = useState('+91 ');
  const [email, setEmail] = useState('');
  const [occupation, setOccupation] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkRel, setLinkRel] = useState('Father');
  const [linkPrimary, setLinkPrimary] = useState(true);
  const [linkEmergency, setLinkEmergency] = useState(true);
  const [saving, setSaving] = useState(false);

  // Profile Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>('overview');
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editOccupation, setEditOccupation] = useState('');
  const [newChildId, setNewChildId] = useState('');
  const [newChildRel, setNewChildRel] = useState('Parent');
  const [revokeReason, setRevokeReason] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [pickupName, setPickupName] = useState('');
  const [pickupRel, setPickupRel] = useState('Uncle');
  const [pickupMobile, setPickupMobile] = useState('');
  const [pickupEnd, setPickupEnd] = useState('');
  const [busy, setBusy] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['guardians-dashboard'],
    queryFn: () =>
      apiRequest<{
        stats: {
          totalGuardians: number;
          activeAccounts: number;
          pendingInvitations: number;
          unregisteredGuardians: number;
          multipleStudentGuardians: number;
          suspendedAccounts: number;
        };
      }>('/school/guardians/dashboard'),
  });

  const directoryQuery = useQuery({
    queryKey: ['guardians-directory', searchQuery, accountFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (searchQuery.trim()) p.set('q', searchQuery.trim());
      if (accountFilter !== 'ALL') p.set('accountStatus', accountFilter);
      const qs = p.toString();
      return apiRequest<{ guardians: GuardianItem[] }>(`/school/guardians${qs ? `?${qs}` : ''}`);
    },
  });

  const studentsListQuery = useQuery({
    queryKey: ['students-for-guardian-link'],
    queryFn: () =>
      apiRequest<{ students: Array<{ id: string; full_name: string; admission_no: string }> }>(
        '/school/students?limit=50'
      ),
  });

  const profileQuery = useQuery({
    queryKey: ['guardian-profile', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<any>(`/school/guardians/${selectedId}`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['guardians-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['guardians-directory'] });
    if (selectedId) queryClient.invalidateQueries({ queryKey: ['guardian-profile', selectedId] });
  };

  const handleCreateGuardian = async () => {
    if (!firstName.trim() || !lastName.trim() || mobile.trim().length < 7) {
      toast.show('First name, last name and mobile number are required', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/school/guardians', {
        method: 'POST',
        body: JSON.stringify({
          firstName: firstName.trim(),
          middleName: middleName.trim() || null,
          lastName: lastName.trim(),
          mobile: mobile.trim(),
          email: email.trim() || null,
          occupation: occupation.trim() || null,
          address: address.trim() ? { currentAddress: address.trim(), city: city.trim() || null } : undefined,
          studentLinks: linkStudentId
            ? [
                {
                  studentId: linkStudentId,
                  relationship: linkRel,
                  isPrimary: linkPrimary,
                  isEmergency: linkEmergency,
                },
              ]
            : [],
        }),
      });
      toast.show('Guardian created successfully', 'success');
      setAddOpen(false);
      setFirstName('');
      setLastName('');
      setMobile('+91 ');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create guardian', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await apiRequest<{ guardians: any[] }>('/school/guardians/export');
      const header = 'FullName,Mobile,Email,Occupation,AccountStatus,InvitationStatus,LinkedStudents';
      const body = res.guardians.map(
        (g) =>
          `"${g.full_name}",${g.mobile},${g.email || ''},"${g.occupation || ''}",${
            g.account_status
          },${g.invitation_status},${g.linked_students_count}`
      );
      const csv = [header, ...body].join('\n');
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'guardians-directory.csv';
        a.click();
        URL.revokeObjectURL(url);
      }
      toast.show(`Exported ${res.guardians.length} guardian(s)`, 'success');
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Export failed', 'error');
    }
  };

  const openProfile = (g: GuardianItem) => {
    setSelectedId(g.id);
    setProfileTab('overview');
    setEditName(g.full_name);
    setEditEmail(g.email || '');
    setEditOccupation(g.occupation || '');
  };

  const columns: TableColumn<GuardianItem>[] = [
    {
      key: 'full_name',
      label: 'Guardian',
      render: (g) => (
        <View>
          <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.text }}>
            {g.full_name}
          </Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>
            {g.occupation || 'Guardian'}
          </Text>
        </View>
      ),
    },
    {
      key: 'contact',
      label: 'Contact',
      render: (g) => (
        <View>
          <Text style={{ fontSize: 13, color: theme.text }}>{g.mobile}</Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>{g.email || '—'}</Text>
        </View>
      ),
    },
    {
      key: 'linked',
      label: 'Linked Students',
      render: (g) => (
        <View>
          <Badge label={`${g.linked_students_count} Student(s)`} tone="primary" />
          {g.linked_students_summary ? (
            <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }} numberOfLines={1}>
              {g.linked_students_summary}
            </Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'account_status',
      label: 'Account',
      render: (g) => (
        <Badge label={g.account_status.replace(/_/g, ' ')} tone={statusTone(g.account_status)} />
      ),
    },
    {
      key: 'invitation_status',
      label: 'Invitation',
      render: (g) => (
        <Badge
          label={g.invitation_status.replace(/_/g, ' ')}
          tone={statusTone(g.invitation_status)}
        />
      ),
    },
    {
      key: 'actions',
      label: 'Profile',
      render: (g) => <Button title="Open" variant="outline" onPress={() => openProfile(g)} />,
    },
  ];

  const stats = dashboardQuery.data?.stats;
  const prof = profileQuery.data;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / People & Academics / Parents & Guardians
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Parents & Guardians</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Manage family information, student relationships and parent access.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {canExport && (
            <Button
              title="Export CSV"
              variant="outline"
              icon={<Download size={15} color={theme.text} />}
              onPress={handleExport}
            />
          )}
          {canCreate && (
            <Button
              title="Add Guardian"
              variant="primary"
              icon={<UserPlus size={15} color="#FFFFFF" />}
              onPress={() => setAddOpen(true)}
            />
          )}
        </View>
      </View>

      {/* 6 Real KPI StatCards */}
      {dashboardQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Guardians" value={stats?.totalGuardians ?? 0} icon={<Users size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Active Accounts" value={stats?.activeAccounts ?? 0} icon={<UserCheck size={18} color={theme.success} />} tone="success" />
          <StatCard title="Pending Invites" value={stats?.pendingInvitations ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Unregistered" value={stats?.unregisteredGuardians ?? 0} icon={<ShieldAlert size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Multi-Student" value={stats?.multipleStudentGuardians ?? 0} icon={<Users size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Suspended" value={stats?.suspendedAccounts ?? 0} icon={<UserX size={18} color={theme.danger} />} tone="danger" />
        </View>
      )}

      {/* Directory */}
      <Card style={{ gap: 12 }}>
        <Input
          placeholder="Search by guardian name, mobile, email or linked student..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          leftIcon={<Search size={16} color={theme.textMuted} />}
        />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ACCOUNT_STATUS_FILTERS.map((st) => {
            const active = accountFilter === st;
            return (
              <Pressable
                key={st}
                onPress={() => setAccountFilter(st)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: FONT_FAMILY.medium,
                    color: active ? theme.primaryDark : theme.textMuted,
                  }}
                >
                  {st.replace(/_/g, ' ')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {directoryQuery.isLoading ? (
          <Skeleton height={220} />
        ) : (directoryQuery.data?.guardians || []).length === 0 ? (
          <EmptyState
            icon={<Users size={28} color={theme.textMuted} />}
            title="No guardians found"
            description="Guardians added during Admission or Student Registration appear here automatically."
          />
        ) : isMobile ? (
          <View style={{ gap: 10 }}>
            {directoryQuery.data!.guardians.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => openProfile(g)}
                style={[styles.mobileCard, { borderColor: theme.border }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                    {g.full_name}
                  </Text>
                  <Badge label={g.account_status.replace(/_/g, ' ')} tone={statusTone(g.account_status)} />
                </View>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  {g.mobile} • {g.linked_students_count} Student(s)
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <DataTable
            data={directoryQuery.data!.guardians}
            columns={columns}
            keyExtractor={(item) => item.id}
          />
        )}
      </Card>

      {/* MODAL: ADD GUARDIAN */}
      <ModalDialog
        visible={addOpen}
        title="Add Parent / Guardian"
        onClose={() => setAddOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setAddOpen(false)} />
            <Button title="Save Guardian" loading={saving} onPress={handleCreateGuardian} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="First Name *" value={firstName} onChangeText={setFirstName} />
          <Input label="Middle Name" value={middleName} onChangeText={setMiddleName} />
          <Input label="Last Name *" value={lastName} onChangeText={setLastName} />
          <Input label="Primary Mobile (+91) *" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" />
          <Input label="Email (optional)" value={email} onChangeText={setEmail} />
          <Input label="Occupation (optional)" value={occupation} onChangeText={setOccupation} />
          <Input label="Current Address (optional)" value={address} onChangeText={setAddress} />
          <Input label="City (optional)" value={city} onChangeText={setCity} />

          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Link Student (Optional)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(studentsListQuery.data?.students || []).slice(0, 8).map((s) => {
              const active = linkStudentId === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setLinkStudentId(active ? '' : s.id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceMuted,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFFFFF' : theme.text }}>
                    {s.full_name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {linkStudentId ? (
            <>
              <Input label="Relationship" value={linkRel} onChangeText={setLinkRel} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: theme.text }}>Primary Guardian</Text>
                <Switch value={linkPrimary} onValueChange={setLinkPrimary} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: theme.text }}>Emergency Contact</Text>
                <Switch value={linkEmergency} onValueChange={setLinkEmergency} />
              </View>
            </>
          ) : null}
        </View>
      </ModalDialog>

      {/* MODAL: GUARDIAN PROFILE */}
      <ModalDialog
        visible={Boolean(selectedId)}
        title={prof?.guardian ? prof.guardian.full_name : 'Guardian Profile'}
        subtitle={
          prof?.guardian
            ? `${prof.guardian.mobile} • Account: ${prof.guardian.account_status}`
            : undefined
        }
        onClose={() => setSelectedId(null)}
        maxWidth={680}
      >
        {profileQuery.isLoading || !prof?.guardian ? (
          <Skeleton height={220} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['overview', 'students', 'account', 'preferences', 'pickups'] as ProfileTab[]).map((pt) => (
                <Pressable
                  key={pt}
                  onPress={() => setProfileTab(pt)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: profileTab === pt ? theme.primary : theme.surfaceMuted,
                      borderColor: profileTab === pt ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: profileTab === pt ? '#FFFFFF' : theme.text,
                      textTransform: 'capitalize',
                    }}
                  >
                    {pt}
                  </Text>
                </Pressable>
              ))}
            </View>

            {profileTab === 'overview' && (
              <View style={{ gap: 10 }}>
                <Input label="Full Name" value={editName} onChangeText={setEditName} />
                <Input label="Email" value={editEmail} onChangeText={setEditEmail} />
                <Input label="Occupation" value={editOccupation} onChangeText={setEditOccupation} />
                {canUpdate && (
                  <Button
                    title="Save Changes"
                    loading={busy}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        await apiRequest(`/school/guardians/${selectedId}`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            fullName: editName.trim(),
                            email: editEmail.trim() || null,
                            occupation: editOccupation.trim() || null,
                          }),
                        });
                        toast.show('Guardian updated', 'success');
                        refreshAll();
                      } catch (e: unknown) {
                        toast.show(e instanceof Error ? e.message : 'Update failed', 'error');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                )}
              </View>
            )}

            {profileTab === 'students' && (
              <View style={{ gap: 10 }}>
                {(prof.linkedStudents || []).map((st: any) => (
                  <View key={st.student_id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {st.student_name} ({st.admission_no})
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {st.relationship} • {st.class_name || 'Unassigned'}
                      </Text>
                    </View>
                    {canRelManage && (
                      <Pressable
                        onPress={async () => {
                          const reason = revokeReason.trim() || 'Relationship revoked by admin';
                          await apiRequest(
                            `/school/guardians/${selectedId}/students/${st.student_id}?reason=${encodeURIComponent(
                              reason
                            )}`,
                            { method: 'DELETE' }
                          );
                          toast.show('Relationship revoked', 'success');
                          refreshAll();
                        }}
                      >
                        <Trash2 size={16} color={theme.danger} />
                      </Pressable>
                    )}
                  </View>
                ))}

                {canRelManage && (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Link Another Student</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {(studentsListQuery.data?.students || []).slice(0, 8).map((s) => (
                        <Pressable
                          key={s.id}
                          onPress={() => setNewChildId(s.id)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: newChildId === s.id ? theme.primary : theme.surfaceMuted,
                              borderColor: newChildId === s.id ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: newChildId === s.id ? '#FFFFFF' : theme.text }}>
                            {s.full_name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Input label="Relationship" value={newChildRel} onChangeText={setNewChildRel} />
                    <Button
                      title="Link Student"
                      variant="secondary"
                      loading={busy}
                      onPress={async () => {
                        if (!newChildId) return;
                        setBusy(true);
                        try {
                          await apiRequest(`/school/guardians/${selectedId}/students`, {
                            method: 'POST',
                            body: JSON.stringify({ studentId: newChildId, relationship: newChildRel }),
                          });
                          toast.show('Student linked', 'success');
                          refreshAll();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </View>
                )}
              </View>
            )}

            {profileTab === 'account' && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {canInvite && (
                    <Button
                      title="Send SMS Invitation"
                      variant="primary"
                      icon={<Send size={14} color="#FFFFFF" />}
                      loading={busy}
                      onPress={async () => {
                        setBusy(true);
                        try {
                          await apiRequest(`/school/guardians/${selectedId}/invitations`, {
                            method: 'POST',
                            body: JSON.stringify({ channel: 'SMS' }),
                          });
                          toast.show('Parent App invitation sent', 'success');
                          refreshAll();
                        } catch (e: unknown) {
                          toast.show(e instanceof Error ? e.message : 'Invite failed', 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  )}
                  {canSuspend && prof.guardian.account_status !== 'SUSPENDED' && (
                    <Button
                      title="Suspend Account"
                      variant="danger"
                      onPress={async () => {
                        await apiRequest(`/school/guardians/${selectedId}/account/suspend`, {
                          method: 'POST',
                          body: JSON.stringify({ reason: suspendReason.trim() || 'Suspended by school admin' }),
                        });
                        toast.show('Account suspended', 'success');
                        refreshAll();
                      }}
                    />
                  )}
                  {canSuspend && prof.guardian.account_status === 'SUSPENDED' && (
                    <Button
                      title="Reactivate Account"
                      variant="secondary"
                      onPress={async () => {
                        await apiRequest(`/school/guardians/${selectedId}/account/reactivate`, {
                          method: 'POST',
                        });
                        toast.show('Account reactivated', 'success');
                        refreshAll();
                      }}
                    />
                  )}
                </View>

                <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Invitations</Text>
                {(prof.invitations || []).map((inv: any) => (
                  <View key={inv.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 12, color: theme.text }}>
                      {inv.channel} → {inv.destination}
                    </Text>
                    <Badge label={inv.status} tone={statusTone(inv.status)} />
                  </View>
                ))}
              </View>
            )}

            {profileTab === 'preferences' && (
              <View style={{ gap: 10 }}>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Emergency safety notifications remain enabled at all times.
                </Text>
                <View style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontSize: 13, color: theme.text }}>SMS Notifications</Text>
                  <Switch
                    value={prof.preferences?.sms_notifications ?? true}
                    disabled={!canPrefs}
                    onValueChange={async (val) => {
                      await apiRequest(`/school/guardians/${selectedId}/preferences`, {
                        method: 'PATCH',
                        body: JSON.stringify({ smsNotifications: val }),
                      });
                      refreshAll();
                    }}
                  />
                </View>
                <View style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontSize: 13, color: theme.text }}>Email Notifications</Text>
                  <Switch
                    value={prof.preferences?.email_notifications ?? true}
                    disabled={!canPrefs}
                    onValueChange={async (val) => {
                      await apiRequest(`/school/guardians/${selectedId}/preferences`, {
                        method: 'PATCH',
                        body: JSON.stringify({ emailNotifications: val }),
                      });
                      refreshAll();
                    }}
                  />
                </View>
                <View style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontSize: 13, color: theme.text }}>Push Notifications</Text>
                  <Switch
                    value={prof.preferences?.push_notifications ?? true}
                    disabled={!canPrefs}
                    onValueChange={async (val) => {
                      await apiRequest(`/school/guardians/${selectedId}/preferences`, {
                        method: 'PATCH',
                        body: JSON.stringify({ pushNotifications: val }),
                      });
                      refreshAll();
                    }}
                  />
                </View>
              </View>
            )}

            {profileTab === 'pickups' && (
              <View style={{ gap: 10 }}>
                {(prof.authorizedPickups || []).map((p: any) => (
                  <View key={p.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {p.person_name} ({p.relationship})
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {p.mobile} {p.end_date ? `• Until ${String(p.end_date).slice(0, 10)}` : ''}
                      </Text>
                    </View>
                    <Badge label={p.status} tone={statusTone(p.status)} />
                    {canPickup && p.status === 'ACTIVE' && (
                      <Pressable
                        onPress={async () => {
                          await apiRequest(
                            `/school/guardians/${selectedId}/authorized-pickups/${p.id}`,
                            { method: 'DELETE' }
                          );
                          refreshAll();
                        }}
                      >
                        <Trash2 size={16} color={theme.danger} />
                      </Pressable>
                    )}
                  </View>
                ))}
                {canPickup && (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Input label="Authorized Person Name" value={pickupName} onChangeText={setPickupName} />
                    <Input label="Relationship" value={pickupRel} onChangeText={setPickupRel} />
                    <Input label="Mobile Number" value={pickupMobile} onChangeText={setPickupMobile} />
                    <Input label="Valid Until (YYYY-MM-DD, optional)" value={pickupEnd} onChangeText={setPickupEnd} />
                    <Button
                      title="Add Authorized Pickup"
                      variant="secondary"
                      onPress={async () => {
                        if (!pickupName.trim() || !pickupMobile.trim()) return;
                        await apiRequest(`/school/guardians/${selectedId}/authorized-pickups`, {
                          method: 'POST',
                          body: JSON.stringify({
                            personName: pickupName.trim(),
                            relationship: pickupRel.trim(),
                            mobile: pickupMobile.trim(),
                            endDate: pickupEnd.trim() || null,
                          }),
                        });
                        setPickupName('');
                        setPickupMobile('');
                        toast.show('Authorized pickup added', 'success');
                        refreshAll();
                      }}
                    />
                  </View>
                )}
              </View>
            )}
          </View>
        )}
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.md },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  breadcrumb: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.medium,
    marginBottom: 4,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  mobileCard: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 4,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});

import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Search,
  Trash2,
  Upload,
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

type MainTab = 'directory' | 'distribution' | 'import';
type ProfileTab = 'overview' | 'attendance' | 'results' | 'edit' | 'guardians' | 'documents' | 'enrollments' | 'audit';

interface StudentItem {
  id: string;
  admission_no: string;
  registration_no: string | null;
  full_name: string;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  dob: string | null;
  gender: string | null;
  blood_group: string | null;
  class_name: string | null;
  section: string | null;
  status: string;
  admission_date: string | null;
  primary_guardian_name: string | null;
  primary_guardian_mobile: string | null;
}

const STATUS_FILTERS = [
  'ALL',
  'ACTIVE',
  'ON_LEAVE',
  'TRANSFERRED',
  'WITHDRAWN',
  'GRADUATED',
  'INACTIVE',
  'ARCHIVED',
] as const;

function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
    case 'VERIFIED':
    case 'ENROLLED':
      return 'success';
    case 'ON_LEAVE':
    case 'PENDING':
      return 'warning';
    case 'GRADUATED':
      return 'purple';
    case 'TRANSFERRED':
    case 'WITHDRAWN':
    case 'ARCHIVED':
    case 'REJECTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function StudentsScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canCreate = isAdmin || hasPermission('students.create');
  const canUpdate = isAdmin || hasPermission('students.update');
  const canStatus = isAdmin || hasPermission('students.status.manage');
  const canExport = isAdmin || hasPermission('students.export');
  const canImport = isAdmin || hasPermission('students.import');
  const canManageGuards = isAdmin || hasPermission('students.guardians.manage');
  const canUploadDocs = isAdmin || hasPermission('students.documents.upload');
  const canDeleteDocs = isAdmin || hasPermission('students.documents.delete');

  const [mainTab, setMainTab] = useState<MainTab>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [genderFilter, setGenderFilter] = useState<string>('ALL');

  // Multi-step Add Student Modal
  const [addOpen, setAddOpen] = useState(false);
  const [addStep, setAddStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('2016-04-15');
  const [gender, setGender] = useState('Male');
  const [bloodGroup, setBloodGroup] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [classId, setClassId] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [prevSchool, setPrevSchool] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRel, setGuardianRel] = useState('Father');
  const [guardianMobile, setGuardianMobile] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [sameAsCurrent, setSameAsCurrent] = useState(true);
  const [savingStudent, setSavingStudent] = useState(false);

  // Profile Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>('overview');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editBlood, setEditBlood] = useState('');
  const [newStatus, setNewStatus] = useState('ACTIVE');
  const [statusReason, setStatusReason] = useState('');
  const [linkGuardName, setLinkGuardName] = useState('');
  const [linkGuardMobile, setLinkGuardMobile] = useState('');
  const [linkGuardRel, setLinkGuardRel] = useState('Mother');
  const [docType, setDocType] = useState('BIRTH_CERTIFICATE');
  const [docUrl, setDocUrl] = useState('');
  const [busy, setBusy] = useState(false);

  // Bulk Import
  const [csvInput, setCsvInput] = useState(
    'firstName,lastName,dob,gender,className,admissionNo,guardianName,guardianMobile,relationship,city,state,postalCode\nAarav,Sharma,2016-04-12,Male,Class 1,,Rajesh Sharma,9876543210,Father,New Delhi,Delhi,110001'
  );
  const [importPreview, setImportPreview] = useState<{ job: any; rows: any[] } | null>(null);
  const [importing, setImporting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['students-dashboard'],
    queryFn: () =>
      apiRequest<{
        stats: {
          totalStudents: number;
          activeStudents: number;
          newAdmissions: number;
          boys: number;
          girls: number;
          onLeave: number;
          inactiveStudents: number;
        };
        classDistribution: Array<{ class_name: string; count: number }>;
      }>('/school/students/dashboard'),
  });

  const directoryQuery = useQuery({
    queryKey: ['students-directory', searchQuery, statusFilter, genderFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (searchQuery.trim()) p.set('q', searchQuery.trim());
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (genderFilter !== 'ALL') p.set('gender', genderFilter);
      const qs = p.toString();
      return apiRequest<{ students: StudentItem[] }>(`/school/students${qs ? `?${qs}` : ''}`);
    },
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions-for-students'],
    queryFn: () =>
      apiRequest<{ sessions: Array<{ id: string; name: string; is_active: boolean }> }>(
        '/school/academic-sessions'
      ),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-students'],
    queryFn: () => apiRequest<{ classes: Array<{ id: string; name: string }> }>('/school/classes'),
  });

  const profileQuery = useQuery({
    queryKey: ['student-profile', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<any>(`/school/students/${selectedId}`),
  });

  const studentAttQuery = useQuery({
    queryKey: ['student-profile-attendance', selectedId],
    enabled: Boolean(selectedId) && profileTab === 'attendance',
    queryFn: () => apiRequest<any>(`/school/attendance/register/student/${selectedId}`),
  });

  const studentResultsQuery = useQuery({
    queryKey: ['student-profile-results', selectedId],
    enabled: Boolean(selectedId) && profileTab === 'results',
    queryFn: () => apiRequest<{ results: any[] }>(`/school/examinations/student/${selectedId}/published-results`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['students-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['students-directory'] });
    if (selectedId) queryClient.invalidateQueries({ queryKey: ['student-profile', selectedId] });
  };

  const handleCreateStudent = async () => {
    if (!firstName.trim() || !lastName.trim() || !guardianName.trim() || !guardianMobile.trim()) {
      toast.show('Student name and guardian name/mobile are required', 'error');
      return;
    }
    setSavingStudent(true);
    try {
      await apiRequest('/school/students', {
        method: 'POST',
        body: JSON.stringify({
          firstName: firstName.trim(),
          middleName: middleName.trim() || null,
          lastName: lastName.trim(),
          dob: dob.trim(),
          gender,
          bloodGroup: bloodGroup.trim() || null,
          academicSessionId: sessionId || sessionsQuery.data?.sessions?.[0]?.id || null,
          classId: classId || classesQuery.data?.classes?.[0]?.id || null,
          admissionNo: admissionNo.trim() || null,
          previousSchool: prevSchool.trim() || null,
          guardians: [
            {
              fullName: guardianName.trim(),
              relationship: guardianRel,
              mobile: guardianMobile.trim(),
              email: guardianEmail.trim() || null,
              isPrimary: true,
              isEmergency: true,
            },
          ],
          address: currentAddress.trim()
            ? {
                currentAddress: currentAddress.trim(),
                sameAsCurrent,
                city: city.trim() || 'City',
                state: stateName.trim() || 'State',
                postalCode: postalCode.trim() || '000000',
              }
            : undefined,
        }),
      });
      toast.show('Student registered successfully', 'success');
      setAddOpen(false);
      setAddStep(1);
      setFirstName('');
      setLastName('');
      setGuardianName('');
      setGuardianMobile('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to register student', 'error');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleExport = async () => {
    try {
      const p = new URLSearchParams();
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (genderFilter !== 'ALL') p.set('gender', genderFilter);
      const res = await apiRequest<{ students: any[] }>(
        `/school/students/export${p.toString() ? `?${p.toString()}` : ''}`
      );
      const header = 'AdmissionNo,FullName,Gender,Class,Section,Status,Guardian,Mobile';
      const body = res.students.map(
        (s) =>
          `${s.admission_no},"${s.full_name}",${s.gender || ''},${s.class_name || ''},${
            s.section || ''
          },${s.status},"${s.guardian_name || ''}",${s.guardian_mobile || ''}`
      );
      const csv = [header, ...body].join('\n');
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'students-directory.csv';
        a.click();
        URL.revokeObjectURL(url);
      }
      toast.show(`Exported ${res.students.length} student(s)`, 'success');
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Export failed', 'error');
    }
  };

  const handlePreviewImport = async () => {
    setImporting(true);
    try {
      const res = await apiRequest<{ job: any; rows: any[] }>('/school/students/import/preview', {
        method: 'POST',
        body: JSON.stringify({ fileName: 'students-upload.csv', csvText: csvInput }),
      });
      setImportPreview(res);
      toast.show(`Preview ready: ${res.job.valid_rows} valid, ${res.job.error_rows} errors`, 'info');
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Preview failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!importPreview?.job?.id) return;
    setImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number }>('/school/students/import/execute', {
        method: 'POST',
        body: JSON.stringify({ jobId: importPreview.job.id }),
      });
      toast.show(`Imported ${res.importedCount} student(s)`, 'success');
      setImportPreview(null);
      setMainTab('directory');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Import execution failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleUpdateProfile = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await apiRequest(`/school/students/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName.trim() || undefined,
          lastName: editLastName.trim() || undefined,
          bloodGroup: editBlood.trim() || null,
        }),
      });
      toast.show('Student profile updated', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeStatus = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await apiRequest(`/school/students/${selectedId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus, reason: statusReason.trim() || null }),
      });
      toast.show(`Student marked ${newStatus}`, 'success');
      setStatusReason('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Status update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGuardian = async () => {
    if (!selectedId || !linkGuardName.trim() || !linkGuardMobile.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/school/students/${selectedId}/guardians`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: linkGuardName.trim(),
          mobile: linkGuardMobile.trim(),
          relationship: linkGuardRel,
        }),
      });
      setLinkGuardName('');
      setLinkGuardMobile('');
      toast.show('Guardian linked', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to link guardian', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadDoc = async () => {
    if (!selectedId || !docUrl.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/school/students/${selectedId}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          documentType: docType,
          fileName: `${docType.toLowerCase()}.pdf`,
          fileUrl: docUrl.trim(),
          mimeType: 'application/pdf',
          fileSize: 102400,
        }),
      });
      setDocUrl('');
      toast.show('Document uploaded', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openProfile = (s: StudentItem) => {
    setSelectedId(s.id);
    setProfileTab('overview');
    setEditFirstName(s.first_name || s.full_name.split(' ')[0] || '');
    setEditLastName(s.last_name || s.full_name.split(' ').slice(-1)[0] || '');
    setEditBlood(s.blood_group || '');
    setNewStatus(s.status || 'ACTIVE');
  };

  const columns: TableColumn<StudentItem>[] = [
    {
      key: 'admission_no',
      label: 'Admission No',
      render: (s) => (
        <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.primary }}>
          {s.admission_no}
        </Text>
      ),
    },
    {
      key: 'full_name',
      label: 'Student',
      render: (s) => (
        <View>
          <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.text }}>
            {s.full_name}
          </Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>
            {s.gender || '—'} • {s.dob ? String(s.dob).slice(0, 10) : 'DOB N/A'}
          </Text>
        </View>
      ),
    },
    {
      key: 'class_name',
      label: 'Class',
      render: (s) => (
        <Text style={{ fontSize: 13, color: theme.text }}>
          {s.class_name || 'Unassigned'} {s.section ? `(${s.section})` : ''}
        </Text>
      ),
    },
    {
      key: 'guardian',
      label: 'Primary Guardian',
      render: (s) => (
        <View>
          <Text style={{ fontSize: 13, color: theme.text }}>{s.primary_guardian_name || '—'}</Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>{s.primary_guardian_mobile || ''}</Text>
        </View>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (s) => <Badge label={s.status.replace(/_/g, ' ')} tone={statusTone(s.status)} />,
    },
    {
      key: 'actions',
      label: 'Profile',
      render: (s) => <Button title="View" variant="outline" onPress={() => openProfile(s)} />,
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
            Dashboard / People & Academics / Students
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Student Management</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Manage student records, profiles, guardians and academic information.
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
          {canImport && (
            <Button
              title="Import Students"
              variant="secondary"
              icon={<Upload size={15} color={theme.primaryDark} />}
              onPress={() => setMainTab('import')}
            />
          )}
          {canCreate && (
            <Button
              title="Add Student"
              variant="primary"
              icon={<UserPlus size={15} color="#FFFFFF" />}
              onPress={() => {
                setAddStep(1);
                setAddOpen(true);
              }}
            />
          )}
        </View>
      </View>

      {/* 7 Real KPI StatCards */}
      {dashboardQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Students" value={stats?.totalStudents ?? 0} icon={<GraduationCap size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Active" value={stats?.activeStudents ?? 0} icon={<UserCheck size={18} color={theme.success} />} tone="success" />
          <StatCard title="New Admissions" value={stats?.newAdmissions ?? 0} icon={<UserPlus size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Boys" value={stats?.boys ?? 0} icon={<Users size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Girls" value={stats?.girls ?? 0} icon={<Users size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="On Leave" value={stats?.onLeave ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Inactive" value={stats?.inactiveStudents ?? 0} icon={<UserX size={18} color={theme.danger} />} tone="danger" />
        </View>
      )}

      {/* Main Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'directory', label: 'Student Directory' },
            { key: 'distribution', label: 'Class Distribution' },
            { key: 'import', label: 'Bulk Import' },
          ] as { key: MainTab; label: string }[]
        ).map((t) => {
          const active = mainTab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setMainTab(t.key)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontFamily: FONT_FAMILY.semiBold,
                  color: active ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB: DIRECTORY */}
      {mainTab === 'directory' && (
        <Card style={{ gap: 12 }}>
          <Input
            placeholder="Search by name, admission no, registration no, or guardian..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            leftIcon={<Search size={16} color={theme.textMuted} />}
          />

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st;
              return (
                <Pressable
                  key={st}
                  onPress={() => setStatusFilter(st)}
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
          ) : (directoryQuery.data?.students || []).length === 0 ? (
            <EmptyState
              icon={<GraduationCap size={28} color={theme.textMuted} />}
              title="No students found"
              description="Enroll students from Admissions or add a student manually."
            />
          ) : isMobile ? (
            <View style={{ gap: 10 }}>
              {directoryQuery.data!.students.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => openProfile(s)}
                  style={[styles.mobileCard, { borderColor: theme.border }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>
                      {s.admission_no}
                    </Text>
                    <Badge label={s.status.replace(/_/g, ' ')} tone={statusTone(s.status)} />
                  </View>
                  <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                    {s.full_name}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {s.class_name || 'Unassigned'} • {s.primary_guardian_name || 'No guardian'}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <DataTable
              data={directoryQuery.data!.students}
              columns={columns}
              keyExtractor={(item) => item.id}
            />
          )}
        </Card>
      )}

      {/* TAB: CLASS DISTRIBUTION */}
      {mainTab === 'distribution' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Class-wise Student Distribution
          </Text>
          {(dashboardQuery.data?.classDistribution || []).map((row) => (
            <View key={row.class_name} style={[styles.listRow, { borderColor: theme.border }]}>
              <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.medium, color: theme.text }}>
                {row.class_name}
              </Text>
              <Badge label={`${row.count} Students`} tone="primary" />
            </View>
          ))}
        </Card>
      )}

      {/* TAB: BULK IMPORT */}
      {mainTab === 'import' && (
        <Card style={{ gap: 12 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Bulk Student CSV Import
          </Text>
          <Text style={{ fontSize: 12, color: theme.textMuted }}>
            Existing students are never overwritten. Duplicate admission numbers and invalid classes
            are flagged during preview.
          </Text>
          <Input
            label="CSV Content"
            value={csvInput}
            onChangeText={setCsvInput}
            multiline
            numberOfLines={6}
          />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title="Validate & Preview" variant="secondary" loading={importing} onPress={handlePreviewImport} />
            {importPreview && importPreview.job.valid_rows > 0 && (
              <Button
                title={`Import ${importPreview.job.valid_rows} Valid Student(s)`}
                variant="primary"
                loading={importing}
                onPress={handleExecuteImport}
              />
            )}
          </View>
          {importPreview && (
            <View style={{ gap: 6, marginTop: 8 }}>
              {importPreview.rows.map((r) => (
                <View key={r.rowNumber} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontSize: 12, color: theme.text, flex: 1 }}>
                    Row {r.rowNumber}: {r.rawData.firstName} {r.rawData.lastName}
                  </Text>
                  <Badge
                    label={r.status === 'VALID' ? 'VALID' : r.errorMessage || 'ERROR'}
                    tone={r.status === 'VALID' ? 'success' : 'danger'}
                  />
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* MODAL: MULTI-STEP ADD STUDENT */}
      <ModalDialog
        visible={addOpen}
        title={`Add Student — Step ${addStep} of 5`}
        subtitle={
          addStep === 1
            ? 'Basic Information'
            : addStep === 2
              ? 'Academic Information'
              : addStep === 3
                ? 'Parent / Guardian Information'
                : addStep === 4
                  ? 'Address Information'
                  : 'Review & Save'
        }
        onClose={() => setAddOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between', width: '100%' }}>
            <Button
              title={addStep === 1 ? 'Cancel' : 'Back'}
              variant="outline"
              onPress={() => (addStep === 1 ? setAddOpen(false) : setAddStep((s) => (s - 1) as any))}
            />
            {addStep < 5 ? (
              <Button title="Next" onPress={() => setAddStep((s) => (s + 1) as any)} />
            ) : (
              <Button title="Save Student" loading={savingStudent} onPress={handleCreateStudent} />
            )}
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          {addStep === 1 && (
            <>
              <Input label="First Name *" value={firstName} onChangeText={setFirstName} />
              <Input label="Middle Name" value={middleName} onChangeText={setMiddleName} />
              <Input label="Last Name *" value={lastName} onChangeText={setLastName} />
              <Input label="Date of Birth (YYYY-MM-DD) *" value={dob} onChangeText={setDob} />
              <Input label="Gender *" value={gender} onChangeText={setGender} />
              <Input label="Blood Group (optional)" value={bloodGroup} onChangeText={setBloodGroup} />
            </>
          )}

          {addStep === 2 && (
            <>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Academic Session</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(sessionsQuery.data?.sessions || []).map((s) => {
                  const active = (sessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setSessionId(s.id)}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceMuted,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: active ? '#FFFFFF' : theme.text }}>
                        {s.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Class</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(classesQuery.data?.classes || []).map((c) => {
                  const active = (classId || classesQuery.data?.classes?.[0]?.id) === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setClassId(c.id)}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceMuted,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: active ? '#FFFFFF' : theme.text }}>
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Input
                label="Custom Admission No (leave blank to auto-generate)"
                value={admissionNo}
                onChangeText={setAdmissionNo}
              />
              <Input label="Previous School (optional)" value={prevSchool} onChangeText={setPrevSchool} />
            </>
          )}

          {addStep === 3 && (
            <>
              <Input label="Primary Guardian Name *" value={guardianName} onChangeText={setGuardianName} />
              <Input label="Relationship *" value={guardianRel} onChangeText={setGuardianRel} />
              <Input
                label="Mobile Number *"
                value={guardianMobile}
                onChangeText={setGuardianMobile}
                keyboardType="phone-pad"
              />
              <Input label="Email (optional)" value={guardianEmail} onChangeText={setGuardianEmail} />
            </>
          )}

          {addStep === 4 && (
            <>
              <Input label="Current Address" value={currentAddress} onChangeText={setCurrentAddress} />
              <Input label="City" value={city} onChangeText={setCity} />
              <Input label="State" value={stateName} onChangeText={setStateName} />
              <Input label="Postal Code" value={postalCode} onChangeText={setPostalCode} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 13, color: theme.text }}>Permanent Address Same as Current</Text>
                <Switch value={sameAsCurrent} onValueChange={setSameAsCurrent} />
              </View>
            </>
          )}

          {addStep === 5 && (
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                Summary
              </Text>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>
                Name: {firstName} {middleName} {lastName}
              </Text>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>
                DOB / Gender: {dob} • {gender}
              </Text>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>
                Guardian: {guardianName} ({guardianRel}) — {guardianMobile}
              </Text>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>
                Address: {currentAddress || 'N/A'}, {city} {stateName}
              </Text>
            </View>
          )}
        </View>
      </ModalDialog>

      {/* MODAL: STUDENT PROFILE */}
      <ModalDialog
        visible={Boolean(selectedId)}
        title={prof?.student ? prof.student.full_name : 'Student Profile'}
        subtitle={
          prof?.student
            ? `${prof.student.admission_no} • ${prof.student.class_name || 'Unassigned'} • ${prof.student.status}`
            : undefined
        }
        onClose={() => setSelectedId(null)}
        maxWidth={680}
      >
        {profileQuery.isLoading || !prof?.student ? (
          <Skeleton height={220} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['overview', 'attendance', 'results', 'edit', 'guardians', 'documents', 'enrollments', 'audit'] as ProfileTab[]).map(
                (pt) => (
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
                )
              )}
            </View>

            {profileTab === 'overview' && (
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 13, color: theme.text }}>
                  Admission No: {prof.student.admission_no}
                </Text>
                <Text style={{ fontSize: 13, color: theme.text }}>
                  Gender: {prof.student.gender || '—'} • Blood Group: {prof.student.blood_group || '—'}
                </Text>
                <Text style={{ fontSize: 13, color: theme.text }}>
                  Class: {prof.student.class_name || 'Unassigned'} {prof.student.section || ''}
                </Text>
                {prof.address && (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Address: {prof.address.current_address}, {prof.address.city}, {prof.address.state}{' '}
                    {prof.address.postal_code}
                  </Text>
                )}
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Guardians Linked: {(prof.guardians || []).length} • Documents:{' '}
                  {(prof.documents || []).length}
                </Text>
              </View>
            )}

            {profileTab === 'attendance' && (
              <View style={{ gap: 10 }}>
                {studentAttQuery.isLoading ? (
                  <Skeleton height={120} />
                ) : (
                  <>
                    <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                      Attendance: {studentAttQuery.data?.summary?.percentage ?? 0}%
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Present: {studentAttQuery.data?.summary?.present ?? 0} • Late:{' '}
                      {studentAttQuery.data?.summary?.late ?? 0} • Absent:{' '}
                      {studentAttQuery.data?.summary?.absent ?? 0} • Leave:{' '}
                      {studentAttQuery.data?.summary?.onLeave ?? 0}
                    </Text>
                    {(studentAttQuery.data?.records || []).slice(0, 15).map((r: any) => (
                      <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                        <Text style={{ fontSize: 12, color: theme.text }}>
                          {String(r.attendance_date).slice(0, 10)}
                        </Text>
                        <Badge label={r.status} tone={statusTone(r.status)} />
                      </View>
                    ))}
                  </>
                )}
              </View>
            )}

            {profileTab === 'results' && (
              <View style={{ gap: 10 }}>
                {studentResultsQuery.isLoading ? (
                  <Skeleton height={100} />
                ) : (studentResultsQuery.data?.results || []).length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    No published examination results available yet.
                  </Text>
                ) : (
                  studentResultsQuery.data!.results.map((r: any) => (
                    <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                      <View>
                        <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                          {r.exam_name} ({r.exam_type})
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          {r.total_obtained}/{r.total_max} ({r.percentage}%) • Grade: {r.overall_grade}
                        </Text>
                      </View>
                      <Badge label={r.result_status} tone={r.result_status === 'PASS' ? 'success' : 'danger'} />
                    </View>
                  ))
                )}
              </View>
            )}

            {profileTab === 'edit' && canUpdate && (
              <View style={{ gap: 10 }}>
                <Input label="First Name" value={editFirstName} onChangeText={setEditFirstName} />
                <Input label="Last Name" value={editLastName} onChangeText={setEditLastName} />
                <Input label="Blood Group" value={editBlood} onChangeText={setEditBlood} />
                <Button title="Save Profile" loading={busy} onPress={handleUpdateProfile} />
              </View>
            )}

            {profileTab === 'guardians' && (
              <View style={{ gap: 10 }}>
                {(prof.guardians || []).map((g: any) => (
                  <View key={g.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {g.full_name} ({g.relationship})
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{g.mobile}</Text>
                    </View>
                    {g.is_primary && <Badge label="Primary" tone="primary" />}
                  </View>
                ))}
                {canManageGuards && (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Input label="Guardian Name" value={linkGuardName} onChangeText={setLinkGuardName} />
                    <Input label="Mobile" value={linkGuardMobile} onChangeText={setLinkGuardMobile} />
                    <Input label="Relationship" value={linkGuardRel} onChangeText={setLinkGuardRel} />
                    <Button title="Link Guardian" variant="secondary" loading={busy} onPress={handleLinkGuardian} />
                  </View>
                )}
              </View>
            )}

            {profileTab === 'documents' && (
              <View style={{ gap: 10 }}>
                {(prof.documents || []).map((d: any) => (
                  <View key={d.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {d.document_type}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>{d.file_name}</Text>
                    </View>
                    <Badge label={d.verification_status} tone={statusTone(d.verification_status)} />
                    {canDeleteDocs && (
                      <Pressable
                        onPress={async () => {
                          await apiRequest(`/school/students/${selectedId}/documents/${d.id}`, {
                            method: 'DELETE',
                          });
                          refreshAll();
                        }}
                      >
                        <Trash2 size={16} color={theme.danger} />
                      </Pressable>
                    )}
                  </View>
                ))}
                {canUploadDocs && (
                  <View style={{ gap: 8 }}>
                    <Input label="Document Type" value={docType} onChangeText={setDocType} />
                    <Input label="File URL (PDF/Image)" value={docUrl} onChangeText={setDocUrl} placeholder="https://..." />
                    <Button title="Upload Document" variant="secondary" loading={busy} onPress={handleUploadDoc} />
                  </View>
                )}
              </View>
            )}

            {profileTab === 'enrollments' && (
              <View style={{ gap: 8 }}>
                {(prof.enrollments || []).length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    No session enrollment records yet.
                  </Text>
                ) : (
                  prof.enrollments.map((e: any) => (
                    <View key={e.id} style={[styles.listRow, { borderColor: theme.border }]}>
                      <View>
                        <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                          {e.session_name} — {e.class_name} {e.section_name || ''}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          Enrolled: {String(e.enrolled_at).slice(0, 10)}
                        </Text>
                      </View>
                      <Badge label={e.status} tone="success" />
                    </View>
                  ))
                )}
              </View>
            )}

            {profileTab === 'audit' && (
              <View style={{ gap: 10 }}>
                {canStatus && (
                  <View style={{ gap: 8 }}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Change Student Status</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {STATUS_FILTERS.filter((s) => s !== 'ALL').map((st) => (
                        <Pressable
                          key={st}
                          onPress={() => setNewStatus(st)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: newStatus === st ? theme.primary : theme.surfaceMuted,
                              borderColor: newStatus === st ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: newStatus === st ? '#FFFFFF' : theme.text }}>
                            {st}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Input
                      label="Reason (required for Transfer / Withdraw / Archive)"
                      value={statusReason}
                      onChangeText={setStatusReason}
                    />
                    <Button title="Update Status" variant="secondary" loading={busy} onPress={handleChangeStatus} />
                  </View>
                )}
                <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Status History</Text>
                {(prof.statusHistory || []).map((h: any) => (
                  <Text key={h.id} style={{ fontSize: 12, color: theme.textMuted }}>
                    • {h.from_status || 'NEW'} → {h.to_status} ({h.changed_by_name})
                    {h.reason ? ` — ${h.reason}` : ''}
                  </Text>
                ))}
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
  tabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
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

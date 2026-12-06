import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BriefcaseBusiness,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react-native';
import {
  Avatar,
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

interface EmployeeItem {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string | null;
  full_name: string;
  designation_name: string | null;
  category: string;
  employment_type: string;
  department_id: string | null;
  department_name?: string | null;
  mobile: string;
  email: string | null;
  joining_date: string;
  qualification: string | null;
  experience_years: number;
  city: string | null;
  state: string | null;
  status: string;
}

interface EmployeesSummary {
  totalEmployees: number;
  teachingStaff: number;
  nonTeachingStaff: number;
  activeEmployees: number;
  onLeaveToday: number;
  newJoinersThisMonth: number;
  pendingVerification: number;
  inactiveEmployees: number;
}

interface EmployeeDetailResponse {
  employee: EmployeeItem & {
    gender?: string | null;
    dob?: string | null;
    current_address?: string | null;
    emergency_name?: string | null;
    emergency_phone?: string | null;
    specialization?: string | null;
    previous_employer?: string | null;
  };
  documents: { id: string; title: string; category: string; file_url: string; verification_status: string }[];
  history: { id: string; action: string; notes: string | null; created_at: string }[];
}

interface DeptOption {
  id: string;
  name: string;
}

const CATEGORIES = [
  '',
  'TEACHING',
  'PRINCIPAL',
  'ADMIN',
  'ACCOUNTS',
  'HR',
  'LIBRARY',
  'TRANSPORT',
  'DRIVER',
  'CANTEEN',
  'SECURITY',
  'SUPPORT',
];

const EMP_TYPES = ['PERMANENT', 'CONTRACT', 'PART_TIME', 'TEMPORARY', 'VISITING', 'CONSULTANT'];

function getStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'PROBATION':
      return 'primary';
    case 'ON_LEAVE':
      return 'warning';
    case 'DRAFT':
      return 'neutral';
    default:
      return 'danger';
  }
}

export function EmployeesScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [saving, setSaving] = useState(false);

  // 6-step wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState('Male');
  const [employeeCode, setEmployeeCode] = useState('');
  const [designationName, setDesignationName] = useState('');
  const [category, setCategory] = useState('TEACHING');
  const [employmentType, setEmploymentType] = useState('PERMANENT');
  const [departmentId, setDepartmentId] = useState('');
  const [qualification, setQualification] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [previousEmployer, setPreviousEmployer] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  // Profile modal
  const [profileId, setProfileId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<
    'overview' | 'personal' | 'employment' | 'professional' | 'documents' | 'history'
  >('overview');
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');

  // Bulk import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importCsv, setImportCsv] = useState(
    'Amit,Kumar,9876511111,TGT Mathematics,TEACHING\nSuman,Devi,9876522222,Librarian,LIBRARY'
  );

  const summaryQuery = useQuery({
    queryKey: ['employees-summary', user?.schoolId],
    queryFn: () =>
      apiRequest<{ summary: EmployeesSummary }>('/school/employees/summary', {}, token),
    enabled: Boolean(token),
  });

  const employeesQuery = useQuery({
    queryKey: ['employees-list', user?.schoolId, search, catFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (catFilter) qs.set('category', catFilter);
      return apiRequest<{ employees: EmployeeItem[] }>(
        `/school/employees?${qs.toString()}`,
        {},
        token
      );
    },
    enabled: Boolean(token),
  });

  const deptsQuery = useQuery({
    queryKey: ['departments-for-employees', user?.schoolId],
    queryFn: () => apiRequest<{ departments: DeptOption[] }>('/school/departments', {}, token),
    enabled: Boolean(token && wizardOpen),
  });

  const profileQuery = useQuery({
    queryKey: ['employee-profile', profileId],
    queryFn: () =>
      apiRequest<EmployeeDetailResponse>(`/school/employees/${profileId}`, {}, token),
    enabled: Boolean(token && profileId),
  });

  function openNewWizard() {
    setEditingId(null);
    setStep(1);
    setFirstName('');
    setLastName('');
    setMobile('');
    setEmail('');
    setGender('Male');
    setEmployeeCode('');
    setDesignationName('');
    setCategory('TEACHING');
    setEmploymentType('PERMANENT');
    setDepartmentId('');
    setQualification('');
    setSpecialization('');
    setExperienceYears('0');
    setPreviousEmployer('');
    setCurrentAddress('');
    setCity('');
    setStateName('');
    setEmergencyName('');
    setEmergencyPhone('');
    setWizardOpen(true);
  }

  function openEditWizard(emp: EmployeeItem) {
    setEditingId(emp.id);
    setStep(1);
    setFirstName(emp.first_name);
    setLastName(emp.last_name || '');
    setMobile(emp.mobile);
    setEmail(emp.email || '');
    setEmployeeCode(emp.employee_code);
    setDesignationName(emp.designation_name || '');
    setCategory(emp.category);
    setEmploymentType(emp.employment_type);
    setDepartmentId(emp.department_id || '');
    setQualification(emp.qualification || '');
    setExperienceYears(String(emp.experience_years || 0));
    setCity(emp.city || '');
    setStateName(emp.state || '');
    setWizardOpen(true);
  }

  async function handleSubmitWizard(asDraft = false) {
    if (!firstName.trim() || !mobile.trim()) {
      showToast('First name and mobile number are required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        employeeCode: employeeCode.trim() || null,
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        mobile: mobile.trim(),
        email: email.trim() || null,
        gender,
        designationName: designationName.trim() || null,
        category,
        employmentType,
        departmentId: departmentId || null,
        qualification: qualification.trim() || null,
        specialization: specialization.trim() || null,
        experienceYears: Number(experienceYears) || 0,
        previousEmployer: previousEmployer.trim() || null,
        currentAddress: currentAddress.trim() || null,
        city: city.trim() || null,
        state: stateName.trim() || null,
        emergencyName: emergencyName.trim() || null,
        emergencyPhone: emergencyPhone.trim() || null,
        status: asDraft ? 'DRAFT' : 'ACTIVE',
      };

      if (editingId) {
        await apiRequest(
          `/school/employees/${editingId}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Employee updated!', 'success');
      } else {
        await apiRequest(
          '/school/employees',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Employee registered!', 'success');
      }
      setWizardOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['employees-list'] });
      await queryClient.invalidateQueries({ queryKey: ['employees-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save employee', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddDocument() {
    if (!profileId || !docTitle.trim() || !docUrl.trim()) {
      showToast('Document title and URL are required', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(
        `/school/employees/${profileId}/documents`,
        {
          method: 'POST',
          body: JSON.stringify({ title: docTitle.trim(), category: 'ID_PROOF', fileUrl: docUrl.trim() }),
        },
        token
      );
      setDocTitle('');
      setDocUrl('');
      await queryClient.invalidateQueries({ queryKey: ['employee-profile', profileId] });
      showToast('Document added!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to add document', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDoc(docId: string) {
    if (!profileId) return;
    await apiRequest(`/school/employees/${profileId}/documents/${docId}`, { method: 'DELETE' }, token);
    await queryClient.invalidateQueries({ queryKey: ['employee-profile', profileId] });
  }

  async function handleBulkImport() {
    const lines = importCsv
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const records = lines.map((line) => {
      const [fn, ln, mob, desig, cat] = line.split(',').map((s) => s.trim());
      return {
        firstName: fn || 'Staff',
        lastName: ln || '',
        mobile: mob || '9999999999',
        designationName: desig || 'Staff',
        category: cat || 'TEACHING',
      };
    });
    if (records.length === 0) return;

    setSaving(true);
    try {
      const res = await apiRequest<{ imported: number; skipped: number }>(
        '/school/employees/import',
        { method: 'POST', body: JSON.stringify({ records }) },
        token
      );
      showToast(`Imported ${res.imported} employees (${res.skipped} skipped)`, 'success');
      setImportOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['employees-list'] });
      await queryClient.invalidateQueries({ queryKey: ['employees-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Import failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  const summary = summaryQuery.data?.summary;
  const employees = employeesQuery.data?.employees || [];

  const columns: TableColumn<EmployeeItem>[] = [
    {
      key: 'name',
      label: 'Employee',
      flex: 1.8,
      render: (row) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={row.full_name} size={34} />
          <View>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{row.full_name}</Text>
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
              {row.employee_code} • {row.mobile}
            </Text>
          </View>
        </View>
      ),
    },
    {
      key: 'role',
      label: 'Designation / Dept',
      flex: 1.4,
      render: (row) => (
        <View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
            {row.designation_name || row.category}
          </Text>
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            {row.department_name || 'Unassigned'}
          </Text>
        </View>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      flex: 0.9,
      render: (row) => <Badge label={row.status} tone={getStatusTone(row.status)} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      flex: 1,
      render: (row) => (
        <View style={styles.rowActions}>
          <Pressable
            onPress={() => {
              setProfileTab('overview');
              setProfileId(row.id);
            }}
            style={styles.iconBtn}
          >
            <Eye size={16} color={theme.primary} />
          </Pressable>
          <Pressable onPress={() => openEditWizard(row)} style={styles.iconBtn}>
            <Edit3 size={16} color={theme.textMuted} />
          </Pressable>
        </View>
      ),
    },
  ];

  return (
    <View style={styles.page}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            Employees &amp; Staff
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Manage your school&apos;s workforce, employee records, departments and employment
            information.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title="Import"
            variant="outline"
            onPress={() => setImportOpen(true)}
            icon={<Upload size={15} color={theme.text} />}
          />
          <Button
            title={viewMode === 'table' ? 'Grid' : 'Table'}
            variant="outline"
            onPress={() => setViewMode((v) => (v === 'table' ? 'grid' : 'table'))}
            icon={
              viewMode === 'table' ? (
                <LayoutGrid size={15} color={theme.text} />
              ) : (
                <List size={15} color={theme.text} />
              )
            }
          />
          <Button
            title="Add Employee"
            onPress={openNewWizard}
            icon={<Plus size={16} color={theme.buttonText} />}
          />
        </View>
      </View>

      {/* 8 KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Employees"
          value={summary?.totalEmployees ?? 0}
          tone="primary"
          icon={<Users size={20} color={theme.primary} />}
        />
        <StatCard
          title="Teaching Staff"
          value={summary?.teachingStaff ?? 0}
          tone="teal"
          icon={<GraduationCap size={20} color={theme.teal} />}
        />
        <StatCard
          title="Non-Teaching"
          value={summary?.nonTeachingStaff ?? 0}
          tone="purple"
          icon={<BriefcaseBusiness size={20} color={theme.purple} />}
        />
        <StatCard
          title="Active"
          value={summary?.activeEmployees ?? 0}
          tone="success"
          icon={<CheckCircle2 size={20} color={theme.success} />}
        />
        <StatCard
          title="On Leave"
          value={summary?.onLeaveToday ?? 0}
          tone="warning"
          icon={<Clock size={20} color={theme.warning} />}
        />
        <StatCard
          title="New Joiners"
          value={summary?.newJoinersThisMonth ?? 0}
          tone="primary"
          icon={<UserPlus size={20} color={theme.primary} />}
        />
        <StatCard
          title="Pending Docs"
          value={summary?.pendingVerification ?? 0}
          tone="warning"
          icon={<FileText size={20} color={theme.warning} />}
        />
        <StatCard
          title="Inactive"
          value={summary?.inactiveEmployees ?? 0}
          tone="danger"
          icon={<UserX size={20} color={theme.danger} />}
        />
      </View>

      {/* Search & Category Filters */}
      <Card style={{ gap: SPACING.md }}>
        <Input
          placeholder="Search employee name, ID, or mobile..."
          value={search}
          onChangeText={setSearch}
          leftIcon={<Search size={17} color={theme.textMuted} />}
        />
        <View style={styles.chipWrap}>
          {CATEGORIES.map((c) => {
            const active = catFilter === c;
            return (
              <Pressable
                key={c || 'ALL'}
                onPress={() => setCatFilter(c)}
                style={[
                  styles.chip,
                  {
                    borderColor: active ? theme.primary : theme.border,
                    backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {c || 'All Categories'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Directory */}
      {employeesQuery.isLoading ? (
        <Skeleton width="100%" height={120} />
      ) : employees.length === 0 ? (
        <EmptyState
          icon={<Users size={26} color={theme.textMuted} />}
          title="No employees registered yet"
          description="Register teachers, librarians, drivers, security, and administrative staff."
          actionLabel="Add Employee"
          onAction={openNewWizard}
        />
      ) : viewMode === 'grid' ? (
        <View style={[styles.gridCards, isMobile && styles.colStack]}>
          {employees.map((emp) => (
            <Card key={emp.id} style={[styles.empCard, !isMobile && styles.empCardDesktop]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={emp.full_name} size={42} />
                <View style={{ flex: 1 }}>
                  <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                    {emp.full_name}
                  </Text>
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    {emp.employee_code} • {emp.designation_name || emp.category}
                  </Text>
                </View>
                <Badge label={emp.status} tone={getStatusTone(emp.status)} />
              </View>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Dept: {emp.department_name || 'Unassigned'} • {emp.mobile}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  title="Profile"
                  variant="secondary"
                  onPress={() => {
                    setProfileTab('overview');
                    setProfileId(emp.id);
                  }}
                />
                <Button title="Edit" variant="outline" onPress={() => openEditWizard(emp)} />
              </View>
            </Card>
          ))}
        </View>
      ) : (
        <DataTable
          data={employees}
          columns={columns}
          keyExtractor={(r) => r.id}
          mobileTitle={(r) => r.full_name}
          mobileSubtitle={(r) =>
            `${r.employee_code} • ${r.designation_name || r.category} • ${r.mobile}`
          }
          mobileBadge={(r) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Badge label={r.status} tone={getStatusTone(r.status)} />
              <Pressable
                onPress={() => {
                  setProfileTab('overview');
                  setProfileId(r.id);
                }}
              >
                <Eye size={17} color={theme.primary} />
              </Pressable>
            </View>
          )}
        />
      )}

      {/* 6-Step Multi-Step Employee Registration Wizard */}
      <ModalDialog
        visible={wizardOpen}
        title={editingId ? 'Edit Employee' : `Add Employee — Step ${step} of 6`}
        subtitle={
          step === 1
            ? 'Personal Information'
            : step === 2
            ? 'Employment Information'
            : step === 3
            ? 'Professional Information'
            : step === 4
            ? 'Contact & Address'
            : step === 5
            ? 'Documents'
            : 'Review & Submit'
        }
        onClose={() => setWizardOpen(false)}
      >
        {step === 1 ? (
          <View style={{ gap: 10 }}>
            <Input label="First Name *" value={firstName} onChangeText={setFirstName} />
            <Input label="Last Name" value={lastName} onChangeText={setLastName} />
            <Input
              label="Mobile Number *"
              value={mobile}
              onChangeText={setMobile}
              keyboardType="phone-pad"
            />
            <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
          </View>
        ) : step === 2 ? (
          <View style={{ gap: 10 }}>
            <Input
              label="Employee ID (leave blank to auto-generate)"
              value={employeeCode}
              onChangeText={setEmployeeCode}
              placeholder="EMP-0001"
            />
            <Input
              label="Designation"
              value={designationName}
              onChangeText={setDesignationName}
              placeholder="e.g. PGT Physics, Librarian, Driver"
            />
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Category</Text>
            <View style={styles.chipWrap}>
              {CATEGORIES.filter(Boolean).map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setCategory(c)}
                  style={[
                    styles.chip,
                    {
                      borderColor: category === c ? theme.primary : theme.border,
                      backgroundColor: category === c ? theme.primaryLight : theme.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: category === c ? theme.primaryDark : theme.textMuted },
                    ]}
                  >
                    {c}
                  </Text>
                </Pressable>
              ))}
            </View>
            {(deptsQuery.data?.departments || []).length > 0 ? (
              <>
                <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Department</Text>
                <View style={styles.chipWrap}>
                  {(deptsQuery.data?.departments || []).map((d) => (
                    <Pressable
                      key={d.id}
                      onPress={() => setDepartmentId(d.id)}
                      style={[
                        styles.chip,
                        {
                          borderColor: departmentId === d.id ? theme.primary : theme.border,
                          backgroundColor:
                            departmentId === d.id ? theme.primaryLight : theme.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: departmentId === d.id ? theme.primaryDark : theme.textMuted },
                        ]}
                      >
                        {d.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
          </View>
        ) : step === 3 ? (
          <View style={{ gap: 10 }}>
            <Input
              label="Qualification"
              value={qualification}
              onChangeText={setQualification}
              placeholder="M.Sc., B.Ed."
            />
            <Input label="Specialization" value={specialization} onChangeText={setSpecialization} />
            <Input
              label="Experience (Years)"
              value={experienceYears}
              onChangeText={setExperienceYears}
              keyboardType="numeric"
            />
            <Input
              label="Previous Employer"
              value={previousEmployer}
              onChangeText={setPreviousEmployer}
            />
          </View>
        ) : step === 4 ? (
          <View style={{ gap: 10 }}>
            <Input label="Current Address" value={currentAddress} onChangeText={setCurrentAddress} />
            <Input label="City" value={city} onChangeText={setCity} />
            <Input label="State" value={stateName} onChangeText={setStateName} />
            <Input label="Emergency Contact Name" value={emergencyName} onChangeText={setEmergencyName} />
            <Input label="Emergency Phone" value={emergencyPhone} onChangeText={setEmergencyPhone} />
          </View>
        ) : step === 5 ? (
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            You can upload ID proofs, qualification certificates, and appointment letters from the
            Employee Profile → Documents tab right after registration.
          </Text>
        ) : (
          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
              Name: {firstName} {lastName}
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>Mobile: {mobile}</Text>
            <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
              Category: {category} ({employmentType})
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
              Designation: {designationName || '—'}
            </Text>
          </View>
        )}

        <View style={styles.wizardBtns}>
          {step > 1 ? (
            <Button title="Previous" variant="outline" onPress={() => setStep((s) => s - 1)} />
          ) : (
            <Button title="Cancel" variant="outline" onPress={() => setWizardOpen(false)} />
          )}
          {step < 6 ? (
            <Button title="Next" onPress={() => setStep((s) => s + 1)} />
          ) : (
            <>
              <Button
                title="Save Draft"
                variant="secondary"
                onPress={() => handleSubmitWizard(true)}
                loading={saving}
              />
              <Button
                title="Submit"
                onPress={() => handleSubmitWizard(false)}
                loading={saving}
              />
            </>
          )}
        </View>
      </ModalDialog>

      {/* Detailed Employee Profile Modal */}
      <ModalDialog
        visible={Boolean(profileId)}
        title={profileQuery.data?.employee.full_name || 'Employee Profile'}
        subtitle={
          profileQuery.data
            ? `${profileQuery.data.employee.employee_code} • ${
                profileQuery.data.employee.designation_name || profileQuery.data.employee.category
              }`
            : undefined
        }
        onClose={() => setProfileId(null)}
      >
        <View style={styles.chipWrap}>
          {(['overview', 'personal', 'employment', 'professional', 'documents', 'history'] as const).map(
            (t) => (
              <Pressable
                key={t}
                onPress={() => setProfileTab(t)}
                style={[
                  styles.chip,
                  {
                    borderColor: profileTab === t ? theme.primary : theme.border,
                    backgroundColor: profileTab === t ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: profileTab === t ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {t.toUpperCase()}
                </Text>
              </Pressable>
            )
          )}
        </View>

        {profileQuery.isLoading ? (
          <Skeleton width="100%" height={80} />
        ) : profileQuery.data ? (
          profileTab === 'overview' ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Department: {profileQuery.data.employee.department_name || 'Unassigned'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Mobile: {profileQuery.data.employee.mobile}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Employment Type: {profileQuery.data.employee.employment_type}
              </Text>
              <Badge
                label={profileQuery.data.employee.status}
                tone={getStatusTone(profileQuery.data.employee.status)}
              />
            </View>
          ) : profileTab === 'personal' ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Email: {profileQuery.data.employee.email || '—'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Address: {profileQuery.data.employee.current_address || profileQuery.data.employee.city || '—'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Emergency: {profileQuery.data.employee.emergency_name || '—'}{' '}
                {profileQuery.data.employee.emergency_phone || ''}
              </Text>
            </View>
          ) : profileTab === 'employment' ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Employee ID: {profileQuery.data.employee.employee_code}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Designation: {profileQuery.data.employee.designation_name || '—'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Joining Date: {profileQuery.data.employee.joining_date?.slice(0, 10)}
              </Text>
            </View>
          ) : profileTab === 'professional' ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Qualification: {profileQuery.data.employee.qualification || '—'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Experience: {profileQuery.data.employee.experience_years} years
              </Text>
            </View>
          ) : profileTab === 'documents' ? (
            <View style={{ gap: 10 }}>
              {profileQuery.data.documents.map((d) => (
                <View key={d.id} style={styles.docRow}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {d.title} ({d.verification_status})
                  </Text>
                  <Pressable onPress={() => handleDeleteDoc(d.id)}>
                    <Trash2 size={15} color={theme.danger} />
                  </Pressable>
                </View>
              ))}
              <Input placeholder="Document title (e.g. Aadhaar)" value={docTitle} onChangeText={setDocTitle} />
              <Input placeholder="Secure document URL" value={docUrl} onChangeText={setDocUrl} />
              <Button title="Upload Document" onPress={handleAddDocument} loading={saving} />
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              {profileQuery.data.history.map((h) => (
                <Text key={h.id} style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  • {h.action} — {h.notes}
                </Text>
              ))}
            </View>
          )
        ) : null}
      </ModalDialog>

      {/* Bulk Import Modal */}
      <ModalDialog
        visible={importOpen}
        title="Bulk Import Employees"
        subtitle="Paste CSV rows: FirstName,LastName,Mobile,Designation,Category"
        onClose={() => setImportOpen(false)}
        confirmLabel="Import Records"
        onConfirm={handleBulkImport}
        loading={saving}
      >
        <Input
          value={importCsv}
          onChangeText={setImportCsv}
          multiline
          style={{ height: 110, textAlignVertical: 'top', paddingTop: 10 }}
        />
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: SPACING.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  headerActions: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  colStack: { flexDirection: 'column' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: 12 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  gridCards: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  empCard: { width: '100%', gap: 10 },
  empCardDesktop: { width: '48.5%', minWidth: 280 },
  wizardBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
    flexWrap: 'wrap',
  },
  docRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

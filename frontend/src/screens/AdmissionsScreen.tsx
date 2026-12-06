import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  GraduationCap,
  Layers,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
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

type SubTab = 'overview' | 'campaigns' | 'applications' | 'capacity' | 'public';
type DetailTab = 'details' | 'documents' | 'history';

interface DashboardResponse {
  stats: {
    totalApplications: number;
    pendingReview: number;
    documentsPending: number;
    approved: number;
    waitlisted: number;
    enrolled: number;
    rejected: number;
  };
  recentApplications: Array<{
    id: string;
    application_number: string;
    status: string;
    first_name: string;
    last_name: string;
    class_name: string;
    session_name: string;
    created_at: string;
  }>;
  upcomingDeadlines: Array<{
    id: string;
    name: string;
    end_date: string;
    status: string;
  }>;
  applicationsByClass: Array<{ class_name: string; applications_count: number }>;
}

interface CampaignItem {
  id: string;
  name: string;
  academic_session_id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  application_fee: string | number;
  currency: string;
  status: string;
  applications_count: number;
  required_documents: string[];
  classes: Array<{ classId: string; seatLimit: number; className: string }>;
}

interface ApplicationItem {
  id: string;
  application_number: string;
  status: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  class_name: string;
  session_name: string;
  campaign_name: string;
  primary_guardian_name: string | null;
  primary_guardian_mobile: string | null;
  reviewer_name: string | null;
  submitted_at: string | null;
  created_at: string;
  enrolled_student_id: string | null;
}

interface CapacityItem {
  class_id: string;
  class_name: string;
  total_seats: number;
  enrolled_count: number;
  approved_reserved: number;
  waitlisted_count: number;
  available_seats: number;
}

const APP_STATUS_FILTERS = [
  'ALL',
  'SUBMITTED',
  'UNDER_REVIEW',
  'DOCUMENTS_PENDING',
  'SHORTLISTED',
  'WAITLISTED',
  'APPROVED',
  'ENROLLED',
  'REJECTED',
] as const;

function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
    case 'APPROVED':
    case 'ENROLLED':
    case 'VERIFIED':
      return 'success';
    case 'SUBMITTED':
    case 'SHORTLISTED':
      return 'primary';
    case 'UNDER_REVIEW':
    case 'WAITLISTED':
    case 'SCHEDULED':
      return 'purple';
    case 'DOCUMENTS_PENDING':
    case 'PAUSED':
    case 'PENDING':
      return 'warning';
    case 'REJECTED':
    case 'WITHDRAWN':
    case 'CLOSED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function AdmissionsScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canManageCampaign = isAdmin || hasPermission('admissions.campaign.manage');
  const canCreateApp = isAdmin || hasPermission('admissions.application.create');
  const canReview = isAdmin || hasPermission('admissions.application.review');
  const canApprove = isAdmin || hasPermission('admissions.application.approve');
  const canReject = isAdmin || hasPermission('admissions.application.reject');
  const canVerifyDocs = isAdmin || hasPermission('admissions.document.verify');
  const canEnroll = isAdmin || hasPermission('admissions.student.enroll');

  const [activeTab, setActiveTab] = useState<SubTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Create Campaign Modal
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [campName, setCampName] = useState('');
  const [campSessionId, setCampSessionId] = useState('');
  const [campStart, setCampStart] = useState(new Date().toISOString().slice(0, 10));
  const [campEnd, setCampEnd] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [campFee, setCampFee] = useState('0');
  const [campInstructions, setCampInstructions] = useState('');
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Create Application Modal
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [appCampaignId, setAppCampaignId] = useState('');
  const [appClassId, setAppClassId] = useState('');
  const [appFirstName, setAppFirstName] = useState('');
  const [appMiddleName, setAppMiddleName] = useState('');
  const [appLastName, setAppLastName] = useState('');
  const [appDob, setAppDob] = useState('2016-05-15');
  const [appGender, setAppGender] = useState('Male');
  const [appBloodGroup, setAppBloodGroup] = useState('');
  const [appOverridePeriod, setAppOverridePeriod] = useState(false);
  const [guardians, setGuardians] = useState([
    { fullName: '', relationship: 'Father', mobile: '', email: '', isPrimary: true },
  ]);
  const [appAddress, setAppAddress] = useState('');
  const [appCity, setAppCity] = useState('');
  const [appState, setAppState] = useState('');
  const [appPostal, setAppPostal] = useState('');
  const [sameAsCurrent, setSameAsCurrent] = useState(true);
  const [prevSchoolName, setPrevSchoolName] = useState('');
  const [prevClass, setPrevClass] = useState('');
  const [savingApp, setSavingApp] = useState(false);

  // Detail & Review Modal
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('details');
  const [noteText, setNoteText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [docTypeInput, setDocTypeInput] = useState('BIRTH_CERTIFICATE');
  const [docUrlInput, setDocUrlInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['admissions-dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/school/admissions/dashboard'),
  });

  const capacityQuery = useQuery({
    queryKey: ['admissions-capacity'],
    queryFn: () => apiRequest<{ capacity: CapacityItem[] }>('/school/admissions/dashboard/class-capacity'),
  });

  const campaignsQuery = useQuery({
    queryKey: ['admissions-campaigns'],
    queryFn: () => apiRequest<{ campaigns: CampaignItem[] }>('/school/admissions/campaigns'),
  });

  const applicationsQuery = useQuery({
    queryKey: ['admissions-applications', searchQuery, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (searchQuery.trim()) p.set('q', searchQuery.trim());
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      const qs = p.toString();
      return apiRequest<{ applications: ApplicationItem[] }>(
        `/school/admissions/applications${qs ? `?${qs}` : ''}`
      );
    },
  });

  const sessionsQuery = useQuery({
    queryKey: ['school-sessions-for-admissions'],
    queryFn: () =>
      apiRequest<{ sessions: Array<{ id: string; name: string; is_active: boolean }> }>(
        '/school/academic-sessions'
      ),
  });

  const classesQuery = useQuery({
    queryKey: ['school-classes-for-admissions'],
    queryFn: () =>
      apiRequest<{ classes: Array<{ id: string; name: string; capacity?: number }> }>('/school/classes'),
  });

  const detailQuery = useQuery({
    queryKey: ['admission-detail', selectedAppId],
    enabled: Boolean(selectedAppId),
    queryFn: () => apiRequest<any>(`/school/admissions/applications/${selectedAppId}`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admissions-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['admissions-capacity'] });
    queryClient.invalidateQueries({ queryKey: ['admissions-campaigns'] });
    queryClient.invalidateQueries({ queryKey: ['admissions-applications'] });
    if (selectedAppId) {
      queryClient.invalidateQueries({ queryKey: ['admission-detail', selectedAppId] });
    }
  };

  // Actions
  const handleCreateCampaign = async () => {
    const sessId = campSessionId || sessionsQuery.data?.sessions?.[0]?.id;
    if (campName.trim().length < 2 || !sessId) {
      toast.show('Campaign name and academic session are required', 'error');
      return;
    }
    setSavingCampaign(true);
    try {
      const classSeats = (classesQuery.data?.classes || []).map((c) => ({
        classId: c.id,
        seatLimit: Number(c.capacity || 40),
      }));
      await apiRequest('/school/admissions/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: campName.trim(),
          academicSessionId: sessId,
          startDate: campStart,
          endDate: campEnd,
          applicationFee: Number(campFee || 0),
          instructions: campInstructions.trim() || null,
          status: 'ACTIVE',
          classSeats,
        }),
      });
      toast.show('Admission campaign created & activated', 'success');
      setCampaignModalOpen(false);
      setCampName('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create campaign', 'error');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleCampaign = async (c: CampaignItem) => {
    const action = c.status === 'ACTIVE' ? 'pause' : 'activate';
    try {
      await apiRequest(`/school/admissions/campaigns/${c.id}/${action}`, { method: 'POST' });
      toast.show(`Campaign ${action}d`, 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Action failed', 'error');
    }
  };

  const handleCreateApplication = async () => {
    const campId = appCampaignId || campaignsQuery.data?.campaigns?.[0]?.id;
    const clsId = appClassId || classesQuery.data?.classes?.[0]?.id;
    if (!campId || !clsId) {
      toast.show('Select an admission campaign and applying class', 'error');
      return;
    }
    if (!appFirstName.trim() || !appLastName.trim() || !guardians[0]?.fullName.trim() || !guardians[0]?.mobile.trim()) {
      toast.show('Student name and primary guardian name & mobile are required', 'error');
      return;
    }
    if (!appAddress.trim() || !appCity.trim() || !appState.trim() || !appPostal.trim()) {
      toast.show('Complete current address details', 'error');
      return;
    }
    setSavingApp(true);
    try {
      await apiRequest('/school/admissions/applications', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: campId,
          applyingClassId: clsId,
          overridePeriod: appOverridePeriod,
          submitNow: true,
          applicant: {
            firstName: appFirstName.trim(),
            middleName: appMiddleName.trim() || null,
            lastName: appLastName.trim(),
            dob: appDob.trim(),
            gender: appGender,
            bloodGroup: appBloodGroup.trim() || null,
          },
          guardians: guardians.map((g, idx) => ({
            fullName: g.fullName.trim(),
            relationship: g.relationship,
            mobile: g.mobile.trim(),
            email: g.email.trim() || null,
            isPrimary: idx === 0 ? true : g.isPrimary,
          })),
          address: {
            currentAddress: appAddress.trim(),
            sameAsCurrent,
            city: appCity.trim(),
            state: appState.trim(),
            postalCode: appPostal.trim(),
          },
          previousSchool: prevSchoolName.trim()
            ? { schoolName: prevSchoolName.trim(), previousClass: prevClass.trim() || null }
            : undefined,
        }),
      });
      toast.show('Application submitted successfully', 'success');
      setAppModalOpen(false);
      setAppFirstName('');
      setAppLastName('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create application', 'error');
    } finally {
      setSavingApp(false);
    }
  };

  const runWorkflowAction = async (endpoint: string, body?: Record<string, any>, successMsg = 'Updated') => {
    if (!selectedAppId) return;
    setActionBusy(true);
    try {
      const res = await apiRequest<any>(`/school/admissions/applications/${selectedAppId}/${endpoint}`, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      toast.show(successMsg, 'success');
      if (endpoint === 'enroll' && res?.student?.admission_no) {
        toast.show(`Student enrolled (${res.student.admission_no})`, 'success');
      }
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddNote = async () => {
    if (!selectedAppId || noteText.trim().length < 2) return;
    setActionBusy(true);
    try {
      await apiRequest(`/school/admissions/applications/${selectedAppId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ noteText: noteText.trim() }),
      });
      setNoteText('');
      toast.show('Internal note added', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to add note', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUploadDoc = async () => {
    if (!selectedAppId || !docUrlInput.trim()) {
      toast.show('Provide a valid document file URL', 'error');
      return;
    }
    setActionBusy(true);
    try {
      await apiRequest(`/school/admissions/applications/${selectedAppId}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          documentType: docTypeInput,
          fileName: `${docTypeInput.toLowerCase()}.pdf`,
          fileUrl: docUrlInput.trim(),
          mimeType: 'application/pdf',
          fileSize: 102400,
        }),
      });
      setDocUrlInput('');
      toast.show('Document attached', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Upload failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleVerifyDoc = async (docId: string) => {
    try {
      await apiRequest(`/school/admissions/documents/${docId}/verify`, { method: 'POST' });
      toast.show('Document verified', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Verify failed', 'error');
    }
  };

  const handleExportCsv = () => {
    const rows = applicationsQuery.data?.applications || [];
    const header = 'ApplicationNumber,StudentName,Class,Session,Guardian,Mobile,Status';
    const body = rows.map(
      (a) =>
        `${a.application_number},"${a.first_name} ${a.last_name}",${a.class_name},${a.session_name},"${
          a.primary_guardian_name || ''
        }",${a.primary_guardian_mobile || ''},${a.status}`
    );
    const csv = [header, ...body].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'admission-applications.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.show('Applications exported to CSV', 'success');
    } else {
      toast.show(`Prepared ${rows.length} rows for CSV export`, 'info');
    }
  };

  const columns: TableColumn<ApplicationItem>[] = [
    {
      key: 'application_number',
      label: 'App No.',
      render: (a) => (
        <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.primary }}>
          {a.application_number}
        </Text>
      ),
    },
    {
      key: 'student',
      label: 'Applicant',
      render: (a) => (
        <View>
          <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.text }}>
            {a.first_name} {a.last_name}
          </Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>{a.campaign_name}</Text>
        </View>
      ),
    },
    {
      key: 'class_name',
      label: 'Class',
      render: (a) => (
        <Text style={{ fontSize: 13, color: theme.text }}>
          {a.class_name} ({a.session_name})
        </Text>
      ),
    },
    {
      key: 'guardian',
      label: 'Guardian',
      render: (a) => (
        <View>
          <Text style={{ fontSize: 13, color: theme.text }}>{a.primary_guardian_name || '—'}</Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>{a.primary_guardian_mobile || ''}</Text>
        </View>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (a) => <Badge label={a.status.replace(/_/g, ' ')} tone={statusTone(a.status)} />,
    },
    {
      key: 'actions',
      label: 'Review',
      render: (a) => (
        <Button
          title="Open"
          variant="outline"
          onPress={() => {
            setDetailTab('details');
            setSelectedAppId(a.id);
          }}
        />
      ),
    },
  ];

  const stats = dashboardQuery.data?.stats;
  const detailApp = detailQuery.data?.application;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / Admissions / Student Admission
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Student Admission</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Manage admission applications, review candidates and enroll new students.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button
            title="Export CSV"
            variant="outline"
            icon={<Download size={15} color={theme.text} />}
            onPress={handleExportCsv}
          />
          {canManageCampaign && (
            <Button
              title="Create Campaign"
              variant="secondary"
              icon={<Layers size={15} color={theme.primaryDark} />}
              onPress={() => setCampaignModalOpen(true)}
            />
          )}
          {canCreateApp && (
            <Button
              title="New Application"
              variant="primary"
              icon={<UserPlus size={15} color="#FFFFFF" />}
              onPress={() => setAppModalOpen(true)}
            />
          )}
        </View>
      </View>

      {/* 7 Real KPI StatCards */}
      {dashboardQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Applications" value={stats?.totalApplications ?? 0} icon={<FileText size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Pending Review" value={stats?.pendingReview ?? 0} icon={<Clock size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Docs Pending" value={stats?.documentsPending ?? 0} icon={<FileCheck size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Approved" value={stats?.approved ?? 0} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" />
          <StatCard title="Waitlisted" value={stats?.waitlisted ?? 0} icon={<Users size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Enrolled" value={stats?.enrolled ?? 0} icon={<GraduationCap size={18} color={theme.success} />} tone="success" />
          <StatCard title="Rejected" value={stats?.rejected ?? 0} icon={<XCircle size={18} color={theme.danger} />} tone="danger" />
        </View>
      )}

      {/* Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'campaigns', label: 'Campaigns' },
            { key: 'applications', label: 'Applications' },
            { key: 'capacity', label: 'Seat Capacity' },
            { key: 'public', label: 'Public Link' },
          ] as { key: SubTab; label: string }[]
        ).map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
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

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <View style={{ gap: SPACING.md }}>
          <Card style={{ gap: 10 }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Recent Applications</Text>
            {(dashboardQuery.data?.recentApplications || []).length === 0 ? (
              <EmptyState
                icon={<UserPlus size={28} color={theme.textMuted} />}
                title="No applications yet"
                description="Create an admission campaign and add your first student application."
              />
            ) : (
              dashboardQuery.data!.recentApplications.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    setDetailTab('details');
                    setSelectedAppId(a.id);
                  }}
                  style={[styles.listRow, { borderColor: theme.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 14, color: theme.text }}>
                      {a.first_name} {a.last_name} ({a.application_number})
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {a.class_name} • {a.session_name}
                    </Text>
                  </View>
                  <Badge label={a.status.replace(/_/g, ' ')} tone={statusTone(a.status)} />
                </Pressable>
              ))
            )}
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Applications by Class</Text>
            {(dashboardQuery.data?.applicationsByClass || []).map((row) => (
              <View key={row.class_name} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.medium, color: theme.text }}>
                  {row.class_name}
                </Text>
                <Badge label={`${row.applications_count} Applications`} tone="primary" />
              </View>
            ))}
          </Card>
        </View>
      )}

      {/* TAB: CAMPAIGNS */}
      {activeTab === 'campaigns' && (
        <Card style={{ gap: 12 }}>
          {(campaignsQuery.data?.campaigns || []).length === 0 ? (
            <EmptyState
              icon={<Layers size={28} color={theme.textMuted} />}
              title="No admission campaigns"
              description="Create an admission campaign for an academic session to start accepting applications."
              actionLabel={canManageCampaign ? 'Create Campaign' : undefined}
              onAction={canManageCampaign ? () => setCampaignModalOpen(true) : undefined}
            />
          ) : (
            campaignsQuery.data!.campaigns.map((c) => (
              <View key={c.id} style={[styles.campaignCard, { borderColor: theme.border }]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                      {c.name}
                    </Text>
                    <Badge label={c.status} tone={statusTone(c.status)} />
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Session: {c.session_name} • {String(c.start_date).slice(0, 10)} →{' '}
                    {String(c.end_date).slice(0, 10)} • Applications: {c.applications_count}
                  </Text>
                </View>
                {canManageCampaign && (
                  <Button
                    title={c.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                    variant="outline"
                    icon={
                      c.status === 'ACTIVE' ? (
                        <PauseCircle size={15} color={theme.warning} />
                      ) : (
                        <PlayCircle size={15} color={theme.success} />
                      )
                    }
                    onPress={() => handleToggleCampaign(c)}
                  />
                )}
              </View>
            ))
          )}
        </Card>
      )}

      {/* TAB: APPLICATIONS */}
      {activeTab === 'applications' && (
        <Card style={{ gap: 12 }}>
          <Input
            placeholder="Search by application number or student name..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            leftIcon={<Search size={16} color={theme.textMuted} />}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {APP_STATUS_FILTERS.map((st) => {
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

          {applicationsQuery.isLoading ? (
            <Skeleton height={220} />
          ) : (applicationsQuery.data?.applications || []).length === 0 ? (
            <EmptyState
              icon={<FileText size={28} color={theme.textMuted} />}
              title="No matching applications"
              description="Try clearing filters or submit a new admission application."
            />
          ) : isMobile ? (
            <View style={{ gap: 10 }}>
              {applicationsQuery.data!.applications.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    setDetailTab('details');
                    setSelectedAppId(a.id);
                  }}
                  style={[styles.mobileCard, { borderColor: theme.border }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>
                      {a.application_number}
                    </Text>
                    <Badge label={a.status.replace(/_/g, ' ')} tone={statusTone(a.status)} />
                  </View>
                  <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                    {a.first_name} {a.last_name}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {a.class_name} • {a.primary_guardian_name} ({a.primary_guardian_mobile})
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <DataTable
              data={applicationsQuery.data!.applications}
              columns={columns}
              keyExtractor={(item) => item.id}
            />
          )}
        </Card>
      )}

      {/* TAB: SEAT CAPACITY */}
      {activeTab === 'capacity' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Class-wise Seat Capacity</Text>
          {(capacityQuery.data?.capacity || []).map((c) => (
            <View key={c.class_id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {c.class_name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Total: {c.total_seats} • Enrolled: {c.enrolled_count} • Approved Reserved:{' '}
                  {c.approved_reserved} • Waitlisted: {c.waitlisted_count}
                </Text>
              </View>
              <Badge
                label={`${c.available_seats} Available`}
                tone={c.available_seats > 0 ? 'success' : 'danger'}
              />
            </View>
          ))}
        </Card>
      )}

      {/* TAB: PUBLIC LINK */}
      {activeTab === 'public' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ExternalLink size={20} color={theme.primary} />
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
              Public Admission Portal Endpoints
            </Text>
          </View>
          <Text style={{ fontSize: 13, color: theme.textMuted }}>
            Share your school's tenant-scoped public admission link with parents. Public endpoints
            expose only active campaign form configuration and require both application number +
            secret tracking token for status lookups.
          </Text>
          <View style={[styles.codeBox, { backgroundColor: theme.surfaceMuted }]}>
            <Text style={{ fontSize: 12, color: theme.text }}>
              GET /api/v1/public/admissions/{user?.schoolCode || 'DEMO01'}/campaign
            </Text>
            <Text style={{ fontSize: 12, color: theme.text }}>
              POST /api/v1/public/admissions/{user?.schoolCode || 'DEMO01'}/applications
            </Text>
            <Text style={{ fontSize: 12, color: theme.text }}>
              POST /api/v1/public/admissions/{user?.schoolCode || 'DEMO01'}/track
            </Text>
          </View>
        </Card>
      )}

      {/* MODAL: CREATE CAMPAIGN */}
      <ModalDialog
        visible={campaignModalOpen}
        title="Create Admission Campaign"
        onClose={() => setCampaignModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setCampaignModalOpen(false)} />
            <Button title="Create & Activate" loading={savingCampaign} onPress={handleCreateCampaign} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input
            label="Campaign Name"
            value={campName}
            onChangeText={setCampName}
            placeholder="e.g., Admissions 2026-27"
          />
          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Academic Session</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(sessionsQuery.data?.sessions || []).map((s) => {
                const active = (campSessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setCampSessionId(s.id)}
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
          </View>
          <Input label="Start Date (YYYY-MM-DD)" value={campStart} onChangeText={setCampStart} />
          <Input label="End Date (YYYY-MM-DD)" value={campEnd} onChangeText={setCampEnd} />
          <Input
            label="Application Fee (INR, optional)"
            value={campFee}
            onChangeText={setCampFee}
            keyboardType="numeric"
          />
          <Input
            label="Instructions"
            value={campInstructions}
            onChangeText={setCampInstructions}
            placeholder="Admission guidelines for parents"
          />
        </View>
      </ModalDialog>

      {/* MODAL: NEW APPLICATION */}
      <ModalDialog
        visible={appModalOpen}
        title="New Admission Application"
        subtitle="Scroll down to complete student, guardian, address and previous school details."
        onClose={() => setAppModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setAppModalOpen(false)} />
            <Button title="Submit Application" loading={savingApp} onPress={handleCreateApplication} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Campaign</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(campaignsQuery.data?.campaigns || []).map((c) => {
                const active = (appCampaignId || campaignsQuery.data?.campaigns?.[0]?.id) === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setAppCampaignId(c.id)}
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
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Applying Class</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(classesQuery.data?.classes || []).map((c) => {
                const active = (appClassId || classesQuery.data?.classes?.[0]?.id) === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setAppClassId(c.id)}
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
          </View>

          <Input label="First Name *" value={appFirstName} onChangeText={setAppFirstName} />
          <Input label="Middle Name" value={appMiddleName} onChangeText={setAppMiddleName} />
          <Input label="Last Name *" value={appLastName} onChangeText={setAppLastName} />
          <Input label="Date of Birth (YYYY-MM-DD) *" value={appDob} onChangeText={setAppDob} />
          <Input label="Gender *" value={appGender} onChangeText={setAppGender} />
          <Input label="Blood Group (optional)" value={appBloodGroup} onChangeText={setAppBloodGroup} />

          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text, marginTop: 6 }]}>
            Parent / Guardian Information
          </Text>
          {guardians.map((g, idx) => (
            <View key={idx} style={[styles.subBox, { borderColor: theme.border }]}>
              <Input
                label={`Guardian ${idx + 1} Full Name *`}
                value={g.fullName}
                onChangeText={(v) =>
                  setGuardians((prev) => prev.map((x, i) => (i === idx ? { ...x, fullName: v } : x)))
                }
              />
              <Input
                label="Relationship *"
                value={g.relationship}
                onChangeText={(v) =>
                  setGuardians((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, relationship: v } : x))
                  )
                }
              />
              <Input
                label="Mobile Number *"
                value={g.mobile}
                onChangeText={(v) =>
                  setGuardians((prev) => prev.map((x, i) => (i === idx ? { ...x, mobile: v } : x)))
                }
                keyboardType="phone-pad"
              />
              <Input
                label="Email (optional)"
                value={g.email}
                onChangeText={(v) =>
                  setGuardians((prev) => prev.map((x, i) => (i === idx ? { ...x, email: v } : x)))
                }
              />
            </View>
          ))}
          <Button
            title="+ Add Another Guardian"
            variant="outline"
            onPress={() =>
              setGuardians((prev) => [
                ...prev,
                { fullName: '', relationship: 'Mother', mobile: '', email: '', isPrimary: false },
              ])
            }
          />

          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text, marginTop: 6 }]}>
            Address Information
          </Text>
          <Input label="Current Address *" value={appAddress} onChangeText={setAppAddress} />
          <Input label="City *" value={appCity} onChangeText={setAppCity} />
          <Input label="State *" value={appState} onChangeText={setAppState} />
          <Input label="Postal Code *" value={appPostal} onChangeText={setAppPostal} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 13, color: theme.text }}>Permanent Address Same as Current</Text>
            <Switch value={sameAsCurrent} onValueChange={setSameAsCurrent} />
          </View>

          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text, marginTop: 6 }]}>
            Previous School (Optional)
          </Text>
          <Input label="Previous School Name" value={prevSchoolName} onChangeText={setPrevSchoolName} />
          <Input label="Previous Class" value={prevClass} onChangeText={setPrevClass} />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 12, color: theme.textMuted, flex: 1 }}>
              Override Campaign Date Window (Internal Admin Entry)
            </Text>
            <Switch value={appOverridePeriod} onValueChange={setAppOverridePeriod} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: APPLICATION DETAIL & REVIEW */}
      <ModalDialog
        visible={Boolean(selectedAppId)}
        title={detailApp ? `${detailApp.application_number} — Review` : 'Application Details'}
        subtitle={detailApp ? `${detailApp.class_name} • ${detailApp.status}` : undefined}
        onClose={() => setSelectedAppId(null)}
        maxWidth={680}
      >
        {detailQuery.isLoading || !detailApp ? (
          <Skeleton height={220} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['details', 'documents', 'history'] as DetailTab[]).map((dt) => (
                <Pressable
                  key={dt}
                  onPress={() => setDetailTab(dt)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: detailTab === dt ? theme.primary : theme.surfaceMuted,
                      borderColor: detailTab === dt ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: detailTab === dt ? '#FFFFFF' : theme.text,
                      textTransform: 'capitalize',
                    }}
                  >
                    {dt}
                  </Text>
                </Pressable>
              ))}
            </View>

            {detailTab === 'details' && (
              <View style={{ gap: 10 }}>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                  {detailQuery.data.applicant?.first_name} {detailQuery.data.applicant?.last_name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  DOB: {String(detailQuery.data.applicant?.dob || '').slice(0, 10)} • Gender:{' '}
                  {detailQuery.data.applicant?.gender}
                </Text>
                <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  Guardians
                </Text>
                {(detailQuery.data.guardians || []).map((g: any) => (
                  <Text key={g.id} style={{ fontSize: 12, color: theme.textMuted }}>
                    • {g.full_name} ({g.relationship}) — {g.mobile}
                  </Text>
                ))}
                {detailQuery.data.address && (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Address: {detailQuery.data.address.current_address},{' '}
                    {detailQuery.data.address.city}, {detailQuery.data.address.state}{' '}
                    {detailQuery.data.address.postal_code}
                  </Text>
                )}

                {/* Workflow Action Buttons */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {canReview && detailApp.status === 'SUBMITTED' && (
                    <Button
                      title="Start Review"
                      variant="secondary"
                      loading={actionBusy}
                      onPress={() => runWorkflowAction('start-review', {}, 'Marked Under Review')}
                    />
                  )}
                  {canReview && ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_PENDING'].includes(detailApp.status) && (
                    <Button
                      title="Shortlist"
                      variant="outline"
                      loading={actionBusy}
                      onPress={() => runWorkflowAction('shortlist', {}, 'Shortlisted')}
                    />
                  )}
                  {canReview && ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'].includes(detailApp.status) && (
                    <Button
                      title="Waitlist"
                      variant="outline"
                      loading={actionBusy}
                      onPress={() => runWorkflowAction('waitlist', {}, 'Added to waitlist')}
                    />
                  )}
                  {canApprove && ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'WAITLISTED'].includes(detailApp.status) && (
                    <Button
                      title="Approve"
                      variant="primary"
                      loading={actionBusy}
                      onPress={() => runWorkflowAction('approve', { overrideDocs: true }, 'Application Approved')}
                    />
                  )}
                  {canReject && !['REJECTED', 'WITHDRAWN', 'ENROLLED'].includes(detailApp.status) && (
                    <Button
                      title="Reject"
                      variant="danger"
                      onPress={() => setRejectModalOpen(true)}
                    />
                  )}
                  {canEnroll && detailApp.status === 'APPROVED' && (
                    <Button
                      title="Enroll Student"
                      variant="primary"
                      icon={<UserCheck size={15} color="#FFFFFF" />}
                      loading={actionBusy}
                      onPress={() =>
                        runWorkflowAction(
                          'enroll',
                          { idempotencyKey: `enroll-${detailApp.id}` },
                          'Student Enrolled Successfully'
                        )
                      }
                    />
                  )}
                  {canEnroll && detailApp.status === 'ENROLLED' && (
                    <Button
                      title="Invite Parent / Guardian"
                      variant="secondary"
                      icon={<Send size={15} color={theme.primaryDark} />}
                      loading={actionBusy}
                      onPress={() => runWorkflowAction('invite-guardian', {}, 'Guardian Invited')}
                    />
                  )}
                </View>
              </View>
            )}

            {detailTab === 'documents' && (
              <View style={{ gap: 10 }}>
                {(detailQuery.data.documents || []).map((doc: any) => (
                  <View key={doc.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {doc.document_type}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {doc.file_name || 'Not uploaded yet'}
                      </Text>
                    </View>
                    <Badge label={doc.status} tone={statusTone(doc.status)} />
                    {canVerifyDocs && doc.status !== 'VERIFIED' && (
                      <Button title="Verify" variant="outline" onPress={() => handleVerifyDoc(doc.id)} />
                    )}
                  </View>
                ))}
                <Input
                  label="Document Type"
                  value={docTypeInput}
                  onChangeText={setDocTypeInput}
                  placeholder="BIRTH_CERTIFICATE"
                />
                <Input
                  label="Document URL (PDF/Image)"
                  value={docUrlInput}
                  onChangeText={setDocUrlInput}
                  placeholder="https://..."
                />
                <Button title="Attach Document" variant="secondary" loading={actionBusy} onPress={handleUploadDoc} />
              </View>
            )}

            {detailTab === 'history' && (
              <View style={{ gap: 10 }}>
                <Input
                  label="Add Internal Review Note"
                  value={noteText}
                  onChangeText={setNoteText}
                  placeholder="Internal admission committee note..."
                />
                <Button title="Save Note" variant="secondary" loading={actionBusy} onPress={handleAddNote} />
                {(detailQuery.data.notes || []).map((n: any) => (
                  <View key={n.id} style={[styles.subBox, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>{n.note_text}</Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      Internal Only • {n.created_by_name}
                    </Text>
                  </View>
                ))}
                <Text style={[TYPOGRAPHY.label, { color: theme.text, marginTop: 6 }]}>
                  Status History
                </Text>
                {(detailQuery.data.statusHistory || []).map((h: any) => (
                  <Text key={h.id} style={{ fontSize: 12, color: theme.textMuted }}>
                    • {h.from_status || 'NEW'} → {h.to_status} ({h.changed_by_name})
                  </Text>
                ))}
              </View>
            )}
          </View>
        )}
      </ModalDialog>

      {/* MODAL: REJECT REASON */}
      <ModalDialog
        visible={rejectModalOpen}
        title="Reject Application"
        subtitle="Provide a clear reason for rejecting this application."
        onClose={() => setRejectModalOpen(false)}
        confirmLabel="Confirm Reject"
        confirmDanger
        loading={actionBusy}
        onConfirm={async () => {
          await runWorkflowAction('reject', { reason: rejectReason }, 'Application Rejected');
          setRejectModalOpen(false);
          setRejectReason('');
        }}
      >
        <Input
          label="Rejection Reason *"
          value={rejectReason}
          onChangeText={setRejectReason}
          placeholder="e.g., Age criteria not met"
        />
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
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  campaignCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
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
  codeBox: {
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 6,
  },
  subBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 8,
  },
});

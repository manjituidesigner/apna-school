import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  MessageSquare,
  MessageSquareWarning,
  Plus,
  Search,
  Send,
  Settings,
  ShieldAlert,
  UserCheck,
} from 'lucide-react-native';
import {
  Badge,
  BadgeTone,
  Button,
  Card,
  EmptyState,
  Input,
  ModalDialog,
  Skeleton,
  StatCard,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

type ComplaintTab = 'overview' | 'directory' | 'categories' | 'tracker';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'RESOLVED':
    case 'CLOSED':
      return 'success';
    case 'SUBMITTED':
    case 'ACKNOWLEDGED':
    case 'ASSIGNED':
    case 'IN_PROGRESS':
    case 'AWAITING_REPORTER':
    case 'UNDER_REVIEW':
      return 'warning';
    case 'ESCALATED':
    case 'REJECTED':
    case 'REOPENED':
    case 'CRITICAL':
    case 'HIGH':
      return 'danger';
    default:
      return 'primary';
  }
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ComplaintsScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<ComplaintTab>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [anonTokenInput, setAnonTokenInput] = useState('');
  const [anonResult, setAnonResult] = useState<any | null>(null);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [createdAnonToken, setCreatedAnonToken] = useState<string | null>(null);

  // Forms
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'NORMAL',
    complaintType: 'GENERAL',
    categoryId: '',
    isConfidential: false,
    isAnonymous: false,
  });
  const [catForm, setCatForm] = useState({ name: '', defaultPriority: 'NORMAL', slaAckHours: '24', slaResolveHours: '168' });
  const [msgText, setMsgText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [resolveForm, setResolveForm] = useState({ resolutionSummary: '', actionTaken: '' });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({ queryKey: ['complaints', 'dashboard'], queryFn: () => apiRequest<any>('/school/complaints/dashboard', { token }), enabled: !!token });
  const listQuery = useQuery({
    queryKey: ['complaints', 'list', statusFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      return apiRequest<any>(`/school/complaints${qs.toString() ? `?${qs.toString()}` : ''}`, { token });
    },
    enabled: !!token,
  });
  const categoriesQuery = useQuery({ queryKey: ['complaints', 'categories'], queryFn: () => apiRequest<any>('/school/complaints/categories', { token }), enabled: !!token });
  const detailQuery = useQuery({
    queryKey: ['complaints', 'detail', selectedId],
    queryFn: () => apiRequest<any>(`/school/complaints/${selectedId}`, { token }),
    enabled: !!token && !!selectedId,
  });
  const notesQuery = useQuery({
    queryKey: ['complaints', 'notes', selectedId],
    queryFn: () => apiRequest<any>(`/school/complaints/${selectedId}/internal-notes`, { token }),
    enabled: !!token && !!selectedId,
    retry: false,
  });

  const invalidateComplaints = () => qc.invalidateQueries({ queryKey: ['complaints'] });

  const stats = dashboardQuery.data?.stats || {};
  const categoryDistribution: any[] = dashboardQuery.data?.categoryDistribution || [];
  const overdueList: any[] = dashboardQuery.data?.overdueList || [];
  const recentComplaints: any[] = dashboardQuery.data?.recentComplaints || [];
  const complaints: any[] = listQuery.data?.complaints || [];
  const categories: any[] = categoriesQuery.data?.categories || [];
  const detail = detailQuery.data;

  const handleSubmitComplaint = async () => {
    if (form.title.trim().length < 3 || form.description.trim().length < 5) {
      toast.show({ type: 'error', title: 'Validation error', message: 'Title and detailed description are required.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/complaints', { method: 'POST', token, body: form });
      toast.show({ type: 'success', title: 'Complaint Submitted', message: `Ref #: ${res.complaint?.reference_number}` });
      setCreateModalOpen(false);
      if (res.anonymousTrackingToken) setCreatedAnonToken(res.anonymousTrackingToken);
      setForm({ title: '', description: '', priority: 'NORMAL', complaintType: 'GENERAL', categoryId: '', isConfidential: false, isAnonymous: false });
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not submit complaint.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCategory = async () => {
    if (!catForm.name.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/complaints/categories', { method: 'POST', token, body: catForm });
      toast.show({ type: 'success', title: 'Category Saved' });
      setCatModalOpen(false);
      setCatForm({ name: '', defaultPriority: 'NORMAL', slaAckHours: '24', slaResolveHours: '168' });
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not save category.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWorkflowAction = async (endpoint: string, body: any = {}) => {
    if (!selectedId) return;
    try {
      await apiRequest(`/school/complaints/${selectedId}/${endpoint}`, { method: 'POST', token, body });
      toast.show({ type: 'success', title: 'Case Updated' });
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Action Blocked', message: err?.message || 'Transition not allowed.' });
    }
  };

  const handleSendMessage = async () => {
    if (!selectedId || !msgText.trim()) return;
    try {
      await apiRequest(`/school/complaints/${selectedId}/messages`, { method: 'POST', token, body: { body: msgText.trim() } });
      setMsgText('');
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not send message.' });
    }
  };

  const handleAddInternalNote = async () => {
    if (!selectedId || !noteText.trim()) return;
    try {
      await apiRequest(`/school/complaints/${selectedId}/internal-notes`, { method: 'POST', token, body: { note: noteText.trim() } });
      setNoteText('');
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add internal note.' });
    }
  };

  const handleResolveCase = async () => {
    if (!selectedId || resolveForm.resolutionSummary.trim().length < 3) return;
    setSubmitting(true);
    try {
      await apiRequest(`/school/complaints/${selectedId}/resolve`, { method: 'POST', token, body: resolveForm });
      toast.show({ type: 'success', title: 'Complaint Resolved' });
      setResolveModalOpen(false);
      setResolveForm({ resolutionSummary: '', actionTaken: '' });
      invalidateComplaints();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not resolve complaint.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAnonToken = async () => {
    if (!anonTokenInput.trim()) return;
    try {
      const res = await apiRequest<any>('/public/complaints/anonymous/verify', {
        method: 'POST',
        body: { trackingToken: anonTokenInput.trim() },
      });
      setAnonResult(res);
    } catch (err: any) {
      setAnonResult(null);
      toast.show({ type: 'error', title: 'Invalid Token', message: err?.message || 'Tracking token not found.' });
    }
  };

  const tabs: { key: ComplaintTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'directory', label: 'All Complaints' },
    { key: 'categories', label: 'Categories & SLA' },
    { key: 'tracker', label: 'Anonymous Tracker' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '23.5%';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Complaints & Grievances</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Track school grievances, SLA compliance, confidential safeguarding cases, internal investigation notes, and resolutions.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Submit Complaint" icon={<Plus size={16} color="#fff" />} onPress={() => setCreateModalOpen(true)} />
          <Button
            title="Export CSV"
            variant="outline"
            icon={<Download size={16} color={theme.primary} />}
            onPress={() =>
              downloadCsv(
                'apna-school-complaints.csv',
                ['Ref #', 'Title', 'Priority', 'Status', 'Reporter', 'Created'],
                complaints.map((c) => [c.reference_number, c.title, c.priority, c.status, c.reporter_display || '', String(c.created_at).slice(0, 10)]),
              )
            }
          />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: cardWidth }}><Skeleton height={92} /></View>)}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Total Complaints" value={String(stats.totalComplaints ?? 0)} icon={<MessageSquareWarning size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="New / Submitted" value={String(stats.newlySubmitted ?? 0)} icon={<Clock size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="In Progress" value={String((stats.assigned ?? 0) + (stats.inProgress ?? 0))} icon={<UserCheck size={18} color={theme.primary} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Escalated" value={String(stats.escalated ?? 0)} icon={<ShieldAlert size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Overdue (SLA)" value={String(stats.overdue ?? 0)} icon={<AlertTriangle size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Resolved / Closed" value={String((stats.resolved ?? 0) + (stats.closed ?? 0))} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="SLA Compliance" value={`${stats.slaCompliancePct ?? 100}%`} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Avg Resolution" value={`${stats.avgResolutionHours ?? 0}h`} icon={<Clock size={18} color={theme.primary} />} tone="purple" /></View>
        </View>
      )}

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable key={t.key} onPress={() => setActiveTab(t.key)} style={[styles.tabPill, { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: active ? '#FFFFFF' : theme.text }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <View style={[styles.twoCol, { flexDirection: isMobile ? 'column' : 'row' }]}>
          <Card style={{ flex: 1, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Category Distribution</Text>
            {categoryDistribution.length === 0 ? (
              <EmptyState title="No complaints yet" description="Submitted complaints will summarize by category here." />
            ) : (
              categoryDistribution.map((c) => (
                <View key={c.category} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{c.category}</Text>
                  <Badge label={`${c.count}`} tone="primary" />
                </View>
              ))
            )}
          </Card>

          <Card style={{ flex: 1.4, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Recent & Overdue Complaints</Text>
            {overdueList.length > 0 && (
              <View style={{ gap: SPACING.xs }}>
                <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color: theme.danger }}>SLA OVERDUE</Text>
                {overdueList.map((o) => (
                  <Pressable key={o.id} onPress={() => setSelectedId(o.id)} style={[styles.listRow, { borderColor: theme.danger }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>{o.reference_number} • {o.title}</Text>
                    <Badge label={o.priority} tone="danger" />
                  </Pressable>
                ))}
              </View>
            )}
            {recentComplaints.length === 0 ? (
              <EmptyState title="No recent complaints" description="Use Submit Complaint to log a new grievance or incident." />
            ) : (
              recentComplaints.map((c) => (
                <Pressable key={c.id} onPress={() => setSelectedId(c.id)} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {c.is_confidential ? '🔒 ' : ''}{c.reference_number} • {c.title}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.priority} • {String(c.created_at).slice(0, 10)}</Text>
                  </View>
                  <Badge label={c.status} tone={statusTone(c.status)} />
                </Pressable>
              ))
            )}
          </Card>
        </View>
      )}

      {/* DIRECTORY */}
      {activeTab === 'directory' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={[styles.sectionHeader, { flexWrap: 'wrap', gap: SPACING.sm }]}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Complaint Directory</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {['', 'SUBMITTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED'].map((st) => (
                <Pressable key={st || 'ALL'} onPress={() => setStatusFilter(st)} style={[styles.chip, { borderColor: statusFilter === st ? theme.primary : theme.border, backgroundColor: statusFilter === st ? theme.primaryLight : theme.surface }]}>
                  <Text style={{ fontSize: 12, color: theme.text }}>{st || 'ALL'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Input placeholder="Search by reference # or title..." value={search} onChangeText={setSearch} leftIcon={<Search size={16} color={theme.textMuted} />} />
          {complaints.length === 0 ? (
            <EmptyState title="No matching complaints" description="Adjust filters or submit a new complaint." />
          ) : (
            complaints.map((c) => (
              <Pressable key={c.id} onPress={() => setSelectedId(c.id)} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {c.is_confidential ? '🔒 ' : ''}{c.reference_number} • {c.title}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {c.reporter_display} • {c.category_name || 'General'} • Priority: {c.priority}
                  </Text>
                </View>
                <Badge label={c.status} tone={statusTone(c.status)} />
              </Pressable>
            ))
          )}
        </Card>
      )}

      {/* CATEGORIES & SLA */}
      {activeTab === 'categories' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Complaint Categories & SLA Targets</Text>
            <Button title="Add Category" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setCatModalOpen(true)} />
          </View>
          {categories.length === 0 ? (
            <EmptyState title="No custom categories" description="Add categories with default priority and SLA acknowledge/resolve hours." />
          ) : (
            categories.map((cat) => (
              <View key={cat.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{cat.name}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Default: {cat.default_priority} • Ack: {cat.sla_ack_hours}h • Resolve: {cat.sla_resolve_hours}h
                  </Text>
                </View>
                <Badge label={cat.requires_confidential ? 'CONFIDENTIAL' : 'STANDARD'} tone={cat.requires_confidential ? 'danger' : 'primary'} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* ANONYMOUS TRACKER */}
      {activeTab === 'tracker' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Anonymous Complaint Status Tracker</Text>
          <View style={{ flexDirection: isMobile ? 'column' : 'row', gap: SPACING.sm }}>
            <View style={{ flex: 1 }}>
              <Input placeholder="Enter anonymous tracking token..." value={anonTokenInput} onChangeText={setAnonTokenInput} leftIcon={<Lock size={16} color={theme.textMuted} />} />
            </View>
            <Button title="Check Status" onPress={handleVerifyAnonToken} />
          </View>
          {anonResult && (
            <View style={{ padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1, borderColor: theme.border, gap: 6 }}>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                {anonResult.complaint?.referenceNumber} • {anonResult.complaint?.title}
              </Text>
              <Badge label={anonResult.complaint?.status} tone={statusTone(anonResult.complaint?.status)} />
              <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>
                Messages ({(anonResult.messages || []).length}):
              </Text>
              {(anonResult.messages || []).map((m: any, idx: number) => (
                <Text key={idx} style={{ fontSize: 13, color: theme.text }}>• [{m.sender_type}] {m.body}</Text>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* CASE DETAIL MODAL */}
      <ModalDialog visible={!!selectedId} title={detail?.complaint ? `${detail.complaint.reference_number} — Case Details` : 'Case Details'} onClose={() => setSelectedId(null)}>
        {detailQuery.isLoading ? (
          <Skeleton height={180} />
        ) : detail?.complaint ? (
          <View style={{ gap: SPACING.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Badge label={detail.complaint.status} tone={statusTone(detail.complaint.status)} />
              <Badge label={detail.complaint.priority} tone={statusTone(detail.complaint.priority)} />
            </View>
            <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 16, color: theme.text }}>{detail.complaint.title}</Text>
            <Text style={{ fontSize: 13, color: theme.textMuted }}>{detail.complaint.description}</Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {detail.complaint.status === 'SUBMITTED' && <Button title="Acknowledge" size="sm" onPress={() => handleWorkflowAction('acknowledge')} />}
              {!['RESOLVED', 'CLOSED', 'REJECTED'].includes(detail.complaint.status) && (
                <>
                  <Button title="Resolve" size="sm" onPress={() => setResolveModalOpen(true)} />
                  <Button title="Escalate" size="sm" variant="danger" onPress={() => handleWorkflowAction('escalate', { reason: 'Escalated by admin' })} />
                </>
              )}
              {detail.complaint.status === 'RESOLVED' && <Button title="Close Case" size="sm" variant="secondary" onPress={() => handleWorkflowAction('close')} />}
              {['RESOLVED', 'CLOSED'].includes(detail.complaint.status) && (
                <Button title="Reopen" size="sm" variant="outline" onPress={() => handleWorkflowAction('reopen', { reason: 'Requires follow-up' })} />
              )}
            </View>

            <Text style={styles.selectLabel(theme.text)}>Reporter-Visible Communication</Text>
            {(detail.messages || []).map((m: any) => (
              <View key={m.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ fontSize: 13, color: theme.text }}>[{m.sender_type}] {m.body}</Text>
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <View style={{ flex: 1 }}><Input placeholder="Reply to reporter..." value={msgText} onChangeText={setMsgText} /></View>
              <Button title="Send" size="sm" onPress={handleSendMessage} />
            </View>

            {notesQuery.data && (
              <>
                <Text style={styles.selectLabel(theme.danger)}>Private Internal Investigation Notes (Hidden from Reporter)</Text>
                {(notesQuery.data.notes || []).map((n: any) => (
                  <View key={n.id} style={[styles.listRow, { borderColor: theme.warning }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>{n.note}</Text>
                  </View>
                ))}
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <View style={{ flex: 1 }}><Input placeholder="Add private investigation note..." value={noteText} onChangeText={setNoteText} /></View>
                  <Button title="Save Note" size="sm" variant="secondary" onPress={handleAddInternalNote} />
                </View>
              </>
            )}
          </View>
        ) : (
          <EmptyState title="Access Restricted" description="You may not have permission to view this confidential case." />
        )}
      </ModalDialog>

      {/* SUBMIT COMPLAINT MODAL */}
      <ModalDialog visible={createModalOpen} title="Submit Complaint / Grievance" onClose={() => setCreateModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Complaint Title" value={form.title} onChangeText={(v) => setForm((p) => ({ ...p, title: v }))} />
          <Input label="Detailed Description" multiline numberOfLines={3} value={form.description} onChangeText={(v) => setForm((p) => ({ ...p, description: v }))} />
          <Text style={styles.selectLabel(theme.text)}>Priority</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].map((pr) => (
              <Pressable key={pr} onPress={() => setForm((p) => ({ ...p, priority: pr }))} style={[styles.chip, { borderColor: form.priority === pr ? theme.primary : theme.border, backgroundColor: form.priority === pr ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{pr}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setForm((p) => ({ ...p, isConfidential: !p.isConfidential }))} style={[styles.chip, { borderColor: form.isConfidential ? theme.danger : theme.border, backgroundColor: form.isConfidential ? theme.surfaceMuted : theme.surface }]}>
              <Text style={{ fontSize: 12, color: theme.text }}>{form.isConfidential ? '✓ Confidential Case' : 'Confidential Case'}</Text>
            </Pressable>
            <Pressable onPress={() => setForm((p) => ({ ...p, isAnonymous: !p.isAnonymous }))} style={[styles.chip, { borderColor: form.isAnonymous ? theme.primary : theme.border, backgroundColor: form.isAnonymous ? theme.primaryLight : theme.surface }]}>
              <Text style={{ fontSize: 12, color: theme.text }}>{form.isAnonymous ? '✓ Anonymous' : 'Submit Anonymously'}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setCreateModalOpen(false)} />
            <Button title={submitting ? 'Submitting...' : 'Submit'} onPress={handleSubmitComplaint} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* ANONYMOUS TOKEN RECEIPT MODAL */}
      <ModalDialog visible={!!createdAnonToken} title="Save Your Anonymous Tracking Token" onClose={() => setCreatedAnonToken(null)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={{ fontSize: 13, color: theme.textMuted }}>
            For your confidentiality, this tracking token is shown only once. Use it in the Anonymous Tracker tab to check updates.
          </Text>
          <View style={{ padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1, borderColor: theme.primary, backgroundColor: theme.surfaceMuted }}>
            <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 14, color: theme.primary }}>{createdAnonToken}</Text>
          </View>
          <Button title="I Have Saved This Token" onPress={() => setCreatedAnonToken(null)} />
        </View>
      </ModalDialog>

      {/* ADD CATEGORY MODAL */}
      <ModalDialog visible={catModalOpen} title="Add Complaint Category" onClose={() => setCatModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Category Name" value={catForm.name} onChangeText={(v) => setCatForm((p) => ({ ...p, name: v }))} />
          <Input label="Acknowledge SLA (Hours)" keyboardType="numeric" value={catForm.slaAckHours} onChangeText={(v) => setCatForm((p) => ({ ...p, slaAckHours: v }))} />
          <Input label="Resolution SLA (Hours)" keyboardType="numeric" value={catForm.slaResolveHours} onChangeText={(v) => setCatForm((p) => ({ ...p, slaResolveHours: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setCatModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Category'} onPress={handleAddCategory} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* RESOLVE MODAL */}
      <ModalDialog visible={resolveModalOpen} title="Resolve Complaint" onClose={() => setResolveModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Resolution Summary" value={resolveForm.resolutionSummary} onChangeText={(v) => setResolveForm((p) => ({ ...p, resolutionSummary: v }))} />
          <Input label="Action Taken (Optional)" value={resolveForm.actionTaken} onChangeText={(v) => setResolveForm((p) => ({ ...p, actionTaken: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setResolveModalOpen(false)} />
            <Button title={submitting ? 'Resolving...' : 'Confirm Resolution'} onPress={handleResolveCase} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.md },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  tabPill: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1 },
  twoCol: { gap: SPACING.lg },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.md, borderWidth: 1 },
  selectLabel: (color: string) => ({ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color }) as any,
});

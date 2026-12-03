import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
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

type SessionStatus = 'DRAFT' | 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';

interface AcademicSessionItem {
  id: string;
  name: string;
  code: string | null;
  status: SessionStatus;
  is_current: boolean;
  start_date: string | null;
  end_date: string | null;
  admission_start_date: string | null;
  admission_end_date: string | null;
  description: string | null;
  students_enrolled?: number;
  created_at: string;
}

interface SessionsResponse {
  sessions: AcademicSessionItem[];
  pagination: { total: number; page: number; limit: number };
  summary: {
    total: number;
    active: number;
    upcoming: number;
    completed: number;
    active_name: string | null;
  };
}

interface SessionSummaryResponse {
  session: AcademicSessionItem;
  counts: { students: number; classes: number };
}

const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'UPCOMING', label: 'Upcoming' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'ARCHIVED', label: 'Archived' },
];

function getStatusTone(status: SessionStatus): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'UPCOMING':
      return 'primary';
    case 'COMPLETED':
      return 'purple';
    case 'ARCHIVED':
      return 'neutral';
    default:
      return 'warning';
  }
}

function formatDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toInputDate(d: string | null): string {
  if (!d) return '';
  return d.slice(0, 10);
}

export function AcademicSessionsScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AcademicSessionItem | null>(null);
  const [activateTarget, setActivateTarget] = useState<AcademicSessionItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AcademicSessionItem | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [startDate, setStartDate] = useState('2026-04-01');
  const [endDate, setEndDate] = useState('2027-03-31');
  const [admissionStartDate, setAdmissionStartDate] = useState('2026-02-01');
  const [admissionEndDate, setAdmissionEndDate] = useState('2026-05-31');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<SessionStatus>('UPCOMING');

  const sessionsQuery = useQuery({
    queryKey: ['academic-sessions', user?.schoolId, search, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      return apiRequest<SessionsResponse>(
        `/school/academic-sessions?${qs.toString()}`,
        {},
        token
      );
    },
    enabled: Boolean(token),
  });

  const detailQuery = useQuery({
    queryKey: ['academic-session-summary', detailId],
    queryFn: () =>
      apiRequest<SessionSummaryResponse>(`/school/academic-sessions/${detailId}/summary`, {}, token),
    enabled: Boolean(token && detailId),
  });

  function suggestNameFromDates(sDate: string, eDate: string) {
    if (sDate.length >= 4 && eDate.length >= 4) {
      const sy = sDate.slice(0, 4);
      const ey = eDate.slice(0, 4);
      if (!name || /^\d{4}-\d{4}$/.test(name)) {
        setName(`${sy}-${ey}`);
        setCode(`AY-${sy}-${ey.slice(2)}`);
      }
    }
  }

  function openCreateModal() {
    setEditingSession(null);
    setName('2026-2027');
    setCode('AY-2026-27');
    setStartDate('2026-04-01');
    setEndDate('2027-03-31');
    setAdmissionStartDate('2026-02-01');
    setAdmissionEndDate('2026-05-31');
    setDescription('');
    setStatus('UPCOMING');
    setFormOpen(true);
  }

  function openEditModal(item: AcademicSessionItem) {
    setEditingSession(item);
    setName(item.name);
    setCode(item.code || '');
    setStartDate(toInputDate(item.start_date));
    setEndDate(toInputDate(item.end_date));
    setAdmissionStartDate(toInputDate(item.admission_start_date));
    setAdmissionEndDate(toInputDate(item.admission_end_date));
    setDescription(item.description || '');
    setStatus(item.status);
    setFormOpen(true);
  }

  async function handleSaveSession(overrideStatus?: SessionStatus) {
    const finalStatus = overrideStatus || status;
    if (!name.trim() || !startDate || !endDate) {
      showToast('Session name, start date, and end date are required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || null,
        startDate,
        endDate,
        admissionStartDate: admissionStartDate || null,
        admissionEndDate: admissionEndDate || null,
        description: description.trim() || null,
        status: finalStatus,
      };
      if (editingSession) {
        await apiRequest(
          `/school/academic-sessions/${editingSession.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Academic session updated!', 'success');
      } else {
        await apiRequest(
          '/school/academic-sessions',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Academic session created!', 'success');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['academic-sessions'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save session', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmActivate() {
    if (!activateTarget) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/academic-sessions/${activateTarget.id}/activate`,
        { method: 'PATCH' },
        token
      );
      showToast(`${activateTarget.name} is now the active session!`, 'success');
      setActivateTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['academic-sessions'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to activate session', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(item: AcademicSessionItem) {
    try {
      await apiRequest(`/school/academic-sessions/${item.id}/archive`, { method: 'PATCH' }, token);
      showToast(`${item.name} archived`, 'info');
      await queryClient.invalidateQueries({ queryKey: ['academic-sessions'] });
    } catch (err: any) {
      showToast(err?.message || 'Cannot archive session', 'error');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/school/academic-sessions/${deleteTarget.id}`, { method: 'DELETE' }, token);
      showToast(`${deleteTarget.name} deleted`, 'info');
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['academic-sessions'] });
    } catch (err: any) {
      showToast(err?.message || 'Cannot delete session', 'error');
    } finally {
      setSaving(false);
    }
  }

  const summary = sessionsQuery.data?.summary;
  const sessions = sessionsQuery.data?.sessions || [];

  const columns: TableColumn<AcademicSessionItem>[] = [
    {
      key: 'name',
      label: 'Session',
      flex: 1.4,
      render: (row) => (
        <View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{row.name}</Text>
          {row.code ? (
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{row.code}</Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'dates',
      label: 'Duration',
      flex: 1.6,
      render: (row) => (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
          {formatDate(row.start_date)} → {formatDate(row.end_date)}
        </Text>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      flex: 1,
      render: (row) => <Badge label={row.status} tone={getStatusTone(row.status)} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      flex: 1.8,
      render: (row) => (
        <View style={styles.rowActions}>
          <Pressable onPress={() => setDetailId(row.id)} style={styles.iconBtn}>
            <Eye size={16} color={theme.primary} />
          </Pressable>
          <Pressable onPress={() => openEditModal(row)} style={styles.iconBtn}>
            <Edit3 size={16} color={theme.textMuted} />
          </Pressable>
          {row.status !== 'ACTIVE' ? (
            <Pressable onPress={() => setActivateTarget(row)} style={styles.iconBtn}>
              <CheckCircle2 size={16} color={theme.success} />
            </Pressable>
          ) : null}
          {row.status !== 'ACTIVE' && row.status !== 'ARCHIVED' ? (
            <Pressable onPress={() => handleArchive(row)} style={styles.iconBtn}>
              <Archive size={16} color={theme.warning} />
            </Pressable>
          ) : null}
          {row.status !== 'ACTIVE' ? (
            <Pressable onPress={() => setDeleteTarget(row)} style={styles.iconBtn}>
              <Trash2 size={16} color={theme.danger} />
            </Pressable>
          ) : null}
        </View>
      ),
    },
  ];

  return (
    <View style={styles.page}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>Academic Sessions</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Manage academic years, session dates and school academic cycles.
          </Text>
        </View>
        <Button
          title="Create Session"
          onPress={openCreateModal}
          icon={<Plus size={16} color={theme.buttonText} />}
        />
      </View>

      {/* Summary KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Sessions"
          value={summary?.total ?? 0}
          tone="primary"
          icon={<Calendar size={20} color={theme.primary} />}
        />
        <StatCard
          title="Active Session"
          value={summary?.active_name || 'None'}
          subtitle={summary?.active ? 'Currently active' : 'No active session'}
          tone="success"
          icon={<CalendarCheck size={20} color={theme.success} />}
        />
        <StatCard
          title="Upcoming"
          value={summary?.upcoming ?? 0}
          tone="teal"
          icon={<Clock size={20} color={theme.teal} />}
        />
        <StatCard
          title="Completed"
          value={summary?.completed ?? 0}
          tone="purple"
          icon={<CheckCircle2 size={20} color={theme.purple} />}
        />
      </View>

      {/* Search & Filters */}
      <Card style={{ gap: SPACING.md }}>
        <View style={[styles.filterRow, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="Search session name or code..."
              value={search}
              onChangeText={setSearch}
              leftIcon={<Search size={17} color={theme.textMuted} />}
            />
          </View>
          {search || statusFilter ? (
            <Button
              title="Clear"
              variant="outline"
              onPress={() => {
                setSearch('');
                setStatusFilter('');
              }}
            />
          ) : null}
        </View>

        <View style={styles.chipWrap}>
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.key;
            return (
              <Pressable
                key={f.label}
                onPress={() => setStatusFilter(f.key)}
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
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Session List */}
      {sessionsQuery.isLoading ? (
        <Card style={{ gap: 12 }}>
          <Skeleton width="100%" height={42} />
          <Skeleton width="100%" height={42} />
        </Card>
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<Calendar size={26} color={theme.textMuted} />}
          title="No academic sessions found"
          description="Create your school's first academic session (e.g. 2026-2027) to begin."
          actionLabel="Create Session"
          onAction={openCreateModal}
        />
      ) : (
        <DataTable
          data={sessions}
          columns={columns}
          keyExtractor={(r) => r.id}
          mobileTitle={(r) => r.name}
          mobileSubtitle={(r) => `${formatDate(r.start_date)} → ${formatDate(r.end_date)}`}
          mobileBadge={(r) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Badge label={r.status} tone={getStatusTone(r.status)} />
              {r.status !== 'ACTIVE' ? (
                <Pressable onPress={() => setActivateTarget(r)}>
                  <CheckCircle2 size={18} color={theme.success} />
                </Pressable>
              ) : null}
              <Pressable onPress={() => setDetailId(r.id)}>
                <Eye size={18} color={theme.primary} />
              </Pressable>
            </View>
          )}
        />
      )}

      {/* Create / Edit Modal */}
      <ModalDialog
        visible={formOpen}
        title={editingSession ? 'Edit Academic Session' : 'Create Academic Session'}
        subtitle="Define session dates, admission window, and status."
        onClose={() => setFormOpen(false)}
      >
        <Input
          label="Session Name *"
          value={name}
          onChangeText={setName}
          placeholder="e.g. 2026-2027"
        />
        <Input label="Session Code" value={code} onChangeText={setCode} placeholder="AY-2026-27" />
        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input
              label="Start Date (YYYY-MM-DD)"
              value={startDate}
              onChangeText={(v) => {
                setStartDate(v);
                suggestNameFromDates(v, endDate);
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="End Date (YYYY-MM-DD)"
              value={endDate}
              onChangeText={(v) => {
                setEndDate(v);
                suggestNameFromDates(startDate, v);
              }}
            />
          </View>
        </View>
        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input
              label="Admission Start"
              value={admissionStartDate}
              onChangeText={setAdmissionStartDate}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Admission End"
              value={admissionEndDate}
              onChangeText={setAdmissionEndDate}
            />
          </View>
        </View>
        <Input
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="Optional notes"
        />

        <View style={styles.modalBtns}>
          <Button title="Cancel" variant="outline" onPress={() => setFormOpen(false)} />
          <Button
            title="Save Draft"
            variant="secondary"
            onPress={() => handleSaveSession('DRAFT')}
            loading={saving}
          />
          <Button
            title="Save Session"
            onPress={() => handleSaveSession()}
            loading={saving}
          />
        </View>
      </ModalDialog>

      {/* Set Active Confirmation */}
      <ModalDialog
        visible={Boolean(activateTarget)}
        title="Switch Active Academic Session?"
        subtitle={`Current Active: ${summary?.active_name || 'None'} → New Active: ${
          activateTarget?.name || ''
        }`}
        onClose={() => setActivateTarget(null)}
        confirmLabel="Activate Session"
        onConfirm={handleConfirmActivate}
        loading={saving}
      >
        <Text style={[TYPOGRAPHY.body, { color: theme.textMuted }]}>
          All future academic operations (enrollments, attendance, fees) will use{' '}
          <Text style={{ fontFamily: FONT_FAMILY.bold, color: theme.text }}>
            {activateTarget?.name}
          </Text>
          . Historical records in previous sessions remain preserved.
        </Text>
      </ModalDialog>

      {/* Delete Confirmation */}
      <ModalDialog
        visible={Boolean(deleteTarget)}
        title="Delete Academic Session?"
        subtitle={`Session: ${deleteTarget?.name || ''}`}
        onClose={() => setDeleteTarget(null)}
        confirmLabel="Delete"
        confirmDanger
        onConfirm={handleConfirmDelete}
        loading={saving}
      >
        <Text style={[TYPOGRAPHY.body, { color: theme.textMuted }]}>
          This action permanently removes this academic session. Are you sure?
        </Text>
      </ModalDialog>

      {/* Session Details & Timeline Modal */}
      <ModalDialog
        visible={Boolean(detailId)}
        title={detailQuery.data?.session.name || 'Session Details'}
        subtitle="Session Timeline & Academic Summary"
        onClose={() => setDetailId(null)}
      >
        {detailQuery.isLoading ? (
          <Skeleton width="100%" height={80} />
        ) : detailQuery.data ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Badge
                label={detailQuery.data.session.status}
                tone={getStatusTone(detailQuery.data.session.status)}
              />
              <Badge label={`${detailQuery.data.counts.students} Students`} tone="primary" />
              <Badge label={`${detailQuery.data.counts.classes} Classes`} tone="teal" />
            </View>
            <View style={[styles.timelineBox, { borderColor: theme.border }]}>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                1. Admission Window: {formatDate(detailQuery.data.session.admission_start_date)} →{' '}
                {formatDate(detailQuery.data.session.admission_end_date)}
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                2. Session Start: {formatDate(detailQuery.data.session.start_date)}
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                3. Session End: {formatDate(detailQuery.data.session.end_date)}
              </Text>
            </View>
          </View>
        ) : null}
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
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  colStack: { flexDirection: 'column' },
  filterRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: 12 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { padding: 4 },
  gridTwo: { flexDirection: 'row', gap: SPACING.sm },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
    flexWrap: 'wrap',
  },
  timelineBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 8,
  },
});

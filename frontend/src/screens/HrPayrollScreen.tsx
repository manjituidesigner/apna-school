import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeIndianRupee,
  Banknote,
  Briefcase,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  Plus,
  UserCheck,
  Users,
  Wallet,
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

type HrTab = 'overview' | 'attendance' | 'leave' | 'payroll' | 'loans';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'PRESENT':
    case 'APPROVED':
    case 'FINALIZED':
    case 'PAID':
    case 'SETTLED':
      return 'success';
    case 'PENDING':
    case 'PROCESSED':
    case 'DRAFT':
    case 'PROBATION':
    case 'LATE':
    case 'HALF_DAY':
      return 'warning';
    case 'ABSENT':
    case 'REJECTED':
    case 'CANCELLED':
    case 'SUSPENDED':
      return 'danger';
    default:
      return 'primary';
  }
}

function formatINR(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

export function HrPayrollScreen({ initialTab = 'overview' }: { initialTab?: HrTab }) {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<HrTab>(initialTab);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [payslipRecord, setPayslipRecord] = useState<any | null>(null);

  // Modals
  const [leaveTypeModalOpen, setLeaveTypeModalOpen] = useState(false);
  const [applyLeaveModalOpen, setApplyLeaveModalOpen] = useState(false);
  const [structureModalOpen, setStructureModalOpen] = useState(false);
  const [assignSalaryModalOpen, setAssignSalaryModalOpen] = useState(false);
  const [runPayrollModalOpen, setRunPayrollModalOpen] = useState(false);
  const [loanModalOpen, setLoanModalOpen] = useState(false);

  // Forms
  const [ltForm, setLtForm] = useState({ code: '', name: '', annualEntitlement: '12', isPaid: true });
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    leaveTypeId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [ssForm, setSsForm] = useState({ name: '', basicPay: '', hra: '0', da: '0', allowances: '0', pfDeduction: '0', ptDeduction: '0' });
  const [assignForm, setAssignForm] = useState({ employeeId: '', salaryStructureId: '' });
  const [runForm, setRunForm] = useState({ periodMonth: new Date().toISOString().slice(0, 7), workingDays: '26' });
  const [loanForm, setLoanForm] = useState({ employeeId: '', recordType: 'ADVANCE', principalAmount: '', monthlyDeduction: '0', reason: '' });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({ queryKey: ['hr', 'dashboard'], queryFn: () => apiRequest<any>('/school/hr/dashboard', { token }), enabled: !!token });
  const employeesQuery = useQuery({ queryKey: ['hr', 'employees'], queryFn: () => apiRequest<any>('/school/hr/employees', { token }), enabled: !!token });
  const attendanceQuery = useQuery({ queryKey: ['hr', 'attendance'], queryFn: () => apiRequest<any>('/school/hr/attendance', { token }), enabled: !!token });
  const leaveTypesQuery = useQuery({ queryKey: ['hr', 'leave-types'], queryFn: () => apiRequest<any>('/school/hr/leave/types', { token }), enabled: !!token });
  const leaveAppsQuery = useQuery({ queryKey: ['hr', 'leave-apps'], queryFn: () => apiRequest<any>('/school/hr/leave/applications', { token }), enabled: !!token });
  const structuresQuery = useQuery({ queryKey: ['hr', 'structures'], queryFn: () => apiRequest<any>('/school/hr/payroll/salary-structures', { token }), enabled: !!token });
  const runsQuery = useQuery({ queryKey: ['hr', 'runs'], queryFn: () => apiRequest<any>('/school/hr/payroll/runs', { token }), enabled: !!token });
  const runDetailQuery = useQuery({
    queryKey: ['hr', 'run-detail', selectedRunId],
    queryFn: () => apiRequest<any>(`/school/hr/payroll/runs/${selectedRunId}`, { token }),
    enabled: !!token && !!selectedRunId,
  });
  const loansQuery = useQuery({ queryKey: ['hr', 'loans'], queryFn: () => apiRequest<any>('/school/hr/loans', { token }), enabled: !!token });
  const exitsQuery = useQuery({ queryKey: ['hr', 'exits'], queryFn: () => apiRequest<any>('/school/hr/exits', { token }), enabled: !!token });

  const invalidateHr = () => qc.invalidateQueries({ queryKey: ['hr'] });

  const stats = dashboardQuery.data?.stats || {};
  const departmentDistribution: any[] = dashboardQuery.data?.departmentDistribution || [];
  const employees: any[] = employeesQuery.data?.employees || [];
  const attendance: any[] = attendanceQuery.data?.attendance || [];
  const leaveTypes: any[] = leaveTypesQuery.data?.leaveTypes || [];
  const leaveApps: any[] = leaveAppsQuery.data?.applications || [];
  const structures: any[] = structuresQuery.data?.structures || [];
  const runs: any[] = runsQuery.data?.runs || [];
  const runRecords: any[] = runDetailQuery.data?.records || [];
  const loans: any[] = loansQuery.data?.loans || [];
  const exits: any[] = exitsQuery.data?.exits || [];

  const handleMarkAttendance = async (employeeId: string, status: 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY') => {
    try {
      await apiRequest('/school/hr/attendance', { method: 'POST', token, body: { employeeId, status } });
      toast.show({ type: 'success', title: `Marked ${status}` });
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not mark attendance.' });
    }
  };

  const handleCreateLeaveType = async () => {
    if (!ltForm.code.trim() || !ltForm.name.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/hr/leave/types', { method: 'POST', token, body: ltForm });
      toast.show({ type: 'success', title: 'Leave Type Saved' });
      setLeaveTypeModalOpen(false);
      setLtForm({ code: '', name: '', annualEntitlement: '12', isPaid: true });
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not save leave type.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyLeave = async () => {
    if (!leaveForm.employeeId || !leaveForm.leaveTypeId || leaveForm.reason.trim().length < 3) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Select employee, leave type, and enter reason.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/hr/leave/applications', { method: 'POST', token, body: leaveForm });
      toast.show({ type: 'success', title: 'Leave Application Submitted' });
      setApplyLeaveModalOpen(false);
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Blocked', message: err?.message || 'Could not submit leave.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveDecision = async (id: string, action: 'approve' | 'reject') => {
    try {
      await apiRequest(`/school/hr/leave/applications/${id}/${action}`, { method: 'POST', token, body: {} });
      toast.show({ type: 'success', title: action === 'approve' ? 'Leave Approved' : 'Leave Rejected' });
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Blocked', message: err?.message || 'Decision failed.' });
    }
  };

  const handleCreateStructure = async () => {
    if (!ssForm.name.trim() || !ssForm.basicPay) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/hr/payroll/salary-structures', { method: 'POST', token, body: ssForm });
      toast.show({ type: 'success', title: 'Salary Structure Created' });
      setStructureModalOpen(false);
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create structure.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignSalary = async () => {
    if (!assignForm.employeeId || !assignForm.salaryStructureId) return;
    setSubmitting(true);
    try {
      await apiRequest(`/school/hr/payroll/employees/${assignForm.employeeId}/assign-salary`, {
        method: 'POST',
        token,
        body: { salaryStructureId: assignForm.salaryStructureId },
      });
      toast.show({ type: 'success', title: 'Salary Structure Assigned' });
      setAssignSalaryModalOpen(false);
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not assign salary.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunPayroll = async () => {
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/hr/payroll/runs', { method: 'POST', token, body: runForm });
      toast.show({ type: 'success', title: 'Payroll Processed', message: `Period ${res.run?.period_month}` });
      setRunPayrollModalOpen(false);
      setSelectedRunId(res.run?.id || null);
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not run payroll.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunAction = async (runId: string, action: 'approve' | 'finalize') => {
    try {
      await apiRequest(`/school/hr/payroll/runs/${runId}/${action}`, { method: 'POST', token, body: {} });
      toast.show({ type: 'success', title: action === 'approve' ? 'Payroll Approved' : 'Payroll Finalized (Locked)' });
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Action Blocked', message: err?.message || 'Cannot update payroll run.' });
    }
  };

  const handlePayRecord = async (recordId: string) => {
    try {
      await apiRequest(`/school/hr/payroll/records/${recordId}/pay`, {
        method: 'POST',
        token,
        body: { paymentMode: 'BANK_TRANSFER', paymentRef: `UTR-${Date.now()}` },
      });
      toast.show({ type: 'success', title: 'Salary Payment Recorded' });
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Payment failed.' });
    }
  };

  const handleAddLoan = async () => {
    if (!loanForm.employeeId || !loanForm.principalAmount) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/hr/loans', { method: 'POST', token, body: loanForm });
      toast.show({ type: 'success', title: 'Loan / Advance Recorded' });
      setLoanModalOpen(false);
      invalidateHr();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not record loan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: HrTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'attendance', label: 'Staff Attendance' },
    { key: 'leave', label: 'Leave Management' },
    { key: 'payroll', label: 'Salary & Payroll' },
    { key: 'loans', label: 'Loans, Exits & Reports' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '23.5%';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>HR, Payroll & Leave</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Manage staff attendance, leave policies & approvals, salary structures, monthly payroll runs, payslips, loans, and exits.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Apply Leave" icon={<CalendarCheck size={16} color="#fff" />} onPress={() => setApplyLeaveModalOpen(true)} />
          <Button title="Run Payroll" variant="secondary" icon={<BadgeIndianRupee size={16} color={theme.text} />} onPress={() => setRunPayrollModalOpen(true)} />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: cardWidth }}><Skeleton height={92} /></View>)}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Total Employees" value={String(stats.totalEmployees ?? 0)} icon={<Users size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Staff" value={String(stats.activeEmployees ?? 0)} icon={<UserCheck size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Present Today" value={String(stats.presentToday ?? 0)} icon={<CheckCircle2 size={18} color={theme.success} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="On Leave Today" value={String(stats.onLeaveToday ?? 0)} icon={<Calendar size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending Leaves" value={String(stats.pendingLeaves ?? 0)} icon={<Clock size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Latest Payroll" value={stats.latestPayrollPeriod || 'N/A'} icon={<FileText size={18} color={theme.primary} />} tone="purple" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Monthly Net Pay" value={formatINR(stats.monthlyPayrollAmount)} icon={<Banknote size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Loans" value={formatINR(stats.outstandingLoans)} icon={<Wallet size={18} color={theme.warning} />} tone="warning" /></View>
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
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Department Headcount</Text>
            {departmentDistribution.length === 0 ? (
              <EmptyState title="No employees" description="Add employees in the Staff Directory to see department distribution." />
            ) : (
              departmentDistribution.map((d) => (
                <View key={d.department} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{d.department}</Text>
                  <Badge label={`${d.count} Staff`} tone="primary" />
                </View>
              ))
            )}
          </Card>

          <Card style={{ flex: 1.4, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Pending Leave Approvals</Text>
            {leaveApps.filter((a) => a.status === 'PENDING').length === 0 ? (
              <EmptyState title="No pending leaves" description="Employee leave requests awaiting HR/Manager review appear here." />
            ) : (
              leaveApps
                .filter((a) => a.status === 'PENDING')
                .map((a) => (
                  <View key={a.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{a.first_name} {a.last_name} • {a.leave_type_name}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{String(a.start_date).slice(0, 10)} → {String(a.end_date).slice(0, 10)} ({a.total_days}d)</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Button title="Approve" size="sm" onPress={() => handleLeaveDecision(a.id, 'approve')} />
                      <Button title="Reject" size="sm" variant="danger" onPress={() => handleLeaveDecision(a.id, 'reject')} />
                    </View>
                  </View>
                ))
            )}
          </Card>
        </View>
      )}

      {/* STAFF ATTENDANCE */}
      {activeTab === 'attendance' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Today's Staff Attendance</Text>
          {employees.length === 0 ? (
            <EmptyState title="No staff found" description="Add employees first to mark daily staff attendance." />
          ) : (
            employees.map((emp) => {
              const rec = attendance.find((a) => a.employee_id === emp.id);
              return (
                <View key={emp.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1, minWidth: 180 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{emp.first_name} {emp.last_name} ({emp.employee_code})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{emp.department_name || 'Staff'} • {emp.designation_name || emp.employment_type}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {rec && <Badge label={rec.status} tone={statusTone(rec.status)} />}
                    <Button title="Present" size="sm" variant="outline" onPress={() => handleMarkAttendance(emp.id, 'PRESENT')} />
                    <Button title="Late" size="sm" variant="outline" onPress={() => handleMarkAttendance(emp.id, 'LATE')} />
                    <Button title="Absent" size="sm" variant="ghost" onPress={() => handleMarkAttendance(emp.id, 'ABSENT')} />
                  </View>
                </View>
              );
            })
          )}
        </Card>
      )}

      {/* LEAVE MANAGEMENT */}
      {activeTab === 'leave' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Leave Types</Text>
              <Button title="Add Leave Type" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setLeaveTypeModalOpen(true)} />
            </View>
            {leaveTypes.length === 0 ? (
              <EmptyState title="No leave types" description="Configure Casual Leave (CL), Sick Leave (SL), Earned Leave (EL), or LWP." />
            ) : (
              leaveTypes.map((lt) => (
                <View key={lt.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{lt.name} ({lt.code})</Text>
                  <Badge label={`${lt.annual_entitlement} days/yr • ${lt.is_paid ? 'PAID' : 'UNPAID'}`} tone={lt.is_paid ? 'success' : 'warning'} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Leave Applications</Text>
              <Button title="Apply Leave" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setApplyLeaveModalOpen(true)} />
            </View>
            {leaveApps.length === 0 ? (
              <EmptyState title="No leave applications" description="Submit a leave application to test holiday-aware calculations and approvals." />
            ) : (
              leaveApps.map((a) => (
                <View key={a.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{a.first_name} {a.last_name} • {a.leave_type_name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{String(a.start_date).slice(0, 10)} → {String(a.end_date).slice(0, 10)} ({a.total_days}d) • {a.reason}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Badge label={a.status} tone={statusTone(a.status)} />
                    {a.status === 'PENDING' && (
                      <>
                        <Button title="Approve" size="sm" onPress={() => handleLeaveDecision(a.id, 'approve')} />
                        <Button title="Reject" size="sm" variant="danger" onPress={() => handleLeaveDecision(a.id, 'reject')} />
                      </>
                    )}
                  </View>
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* SALARY & PAYROLL */}
      {activeTab === 'payroll' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Salary Structures</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button title="New Structure" size="sm" onPress={() => setStructureModalOpen(true)} />
                <Button title="Assign Staff" size="sm" variant="secondary" onPress={() => setAssignSalaryModalOpen(true)} />
              </View>
            </View>
            {structures.length === 0 ? (
              <EmptyState title="No salary structures" description="Create a salary structure (Basic, HRA, PF, PT) and assign it to staff." />
            ) : (
              structures.map((s) => (
                <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{s.name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Basic: {formatINR(s.basic_pay)} • HRA: {formatINR(s.hra)} • PF: {formatINR(s.pf_deduction)}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Monthly Payroll Runs</Text>
              <Button title="Run Payroll" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setRunPayrollModalOpen(true)} />
            </View>
            {runs.length === 0 ? (
              <EmptyState title="No payroll runs" description="Click Run Payroll to compute integer-paise monthly salaries." />
            ) : (
              runs.map((r) => (
                <View key={r.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>Period {r.period_month} • Net {formatINR(r.total_net)}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>Gross: {formatINR(r.total_gross)} • Deductions: {formatINR(r.total_deductions)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Badge label={r.status} tone={statusTone(r.status)} />
                    {r.status === 'PROCESSED' && <Button title="Approve" size="sm" onPress={() => handleRunAction(r.id, 'approve')} />}
                    {r.status === 'APPROVED' && <Button title="Finalize" size="sm" onPress={() => handleRunAction(r.id, 'finalize')} />}
                    <Button title="Payslips" size="sm" variant="outline" onPress={() => setSelectedRunId(r.id)} />
                  </View>
                </View>
              ))
            )}
          </Card>

          {selectedRunId && (
            <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Employee Payslips</Text>
              {runRecords.map((rec) => (
                <View key={rec.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{rec.first_name} {rec.last_name} ({rec.employee_code})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Paid Days: {rec.paid_days}/{rec.working_days} • Net Payable: {formatINR(rec.net_payable)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Badge label={rec.payment_status} tone={statusTone(rec.payment_status)} />
                    {rec.payment_status === 'PENDING' && <Button title="Record Pay" size="sm" onPress={() => handlePayRecord(rec.id)} />}
                    <Button title="View Slip" size="sm" variant="outline" onPress={() => setPayslipRecord(rec)} />
                  </View>
                </View>
              ))}
            </Card>
          )}
        </View>
      )}

      {/* LOANS, EXITS & REPORTS */}
      {activeTab === 'loans' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Loans, Advances, Exits & Exports</Text>
            <Button title="Add Loan / Advance" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setLoanModalOpen(true)} />
          </View>
          <Text style={{ fontSize: 12, color: theme.textMuted }}>
            Active Loans/Advances: {loans.length} • Exit Requests: {exits.length}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            <Button
              title="Export Employees HR CSV"
              variant="outline"
              icon={<Download size={15} color={theme.primary} />}
              onPress={() =>
                downloadCsv(
                  'hr-employees.csv',
                  ['Code', 'Name', 'Department', 'Status', 'Salary Structure', 'Bank'],
                  employees.map((e) => [e.employee_code, `${e.first_name} ${e.last_name}`, e.department_name || '', e.employment_status, e.salary_structure_name || '', e.bank_account_masked || '']),
                )
              }
            />
            <Button
              title="Export Payroll Runs CSV"
              variant="outline"
              icon={<Download size={15} color={theme.primary} />}
              onPress={() =>
                downloadCsv(
                  'hr-payroll-runs.csv',
                  ['Period', 'Working Days', 'Gross', 'Deductions', 'Net', 'Status'],
                  runs.map((r) => [r.period_month, r.working_days, r.total_gross, r.total_deductions, r.total_net, r.status]),
                )
              }
            />
          </View>
        </Card>
      )}

      {/* MODALS */}
      <ModalDialog visible={leaveTypeModalOpen} title="Add Leave Type" onClose={() => setLeaveTypeModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Code (e.g. CL, SL, EL)" value={ltForm.code} onChangeText={(v) => setLtForm((p) => ({ ...p, code: v.toUpperCase() }))} />
          <Input label="Leave Name" value={ltForm.name} onChangeText={(v) => setLtForm((p) => ({ ...p, name: v }))} />
          <Input label="Annual Entitlement (Days)" keyboardType="numeric" value={ltForm.annualEntitlement} onChangeText={(v) => setLtForm((p) => ({ ...p, annualEntitlement: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setLeaveTypeModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Leave Type'} onPress={handleCreateLeaveType} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={applyLeaveModalOpen} title="Apply for Leave" onClose={() => setApplyLeaveModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Employee</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {employees.map((e) => (
              <Pressable key={e.id} onPress={() => setLeaveForm((p) => ({ ...p, employeeId: e.id }))} style={[styles.chip, { borderColor: leaveForm.employeeId === e.id ? theme.primary : theme.border, backgroundColor: leaveForm.employeeId === e.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{e.first_name} {e.last_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Leave Type</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {leaveTypes.map((lt) => (
              <Pressable key={lt.id} onPress={() => setLeaveForm((p) => ({ ...p, leaveTypeId: lt.id }))} style={[styles.chip, { borderColor: leaveForm.leaveTypeId === lt.id ? theme.primary : theme.border, backgroundColor: leaveForm.leaveTypeId === lt.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{lt.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Start Date (YYYY-MM-DD)" value={leaveForm.startDate} onChangeText={(v) => setLeaveForm((p) => ({ ...p, startDate: v }))} />
          <Input label="End Date (YYYY-MM-DD)" value={leaveForm.endDate} onChangeText={(v) => setLeaveForm((p) => ({ ...p, endDate: v }))} />
          <Input label="Reason" value={leaveForm.reason} onChangeText={(v) => setLeaveForm((p) => ({ ...p, reason: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setApplyLeaveModalOpen(false)} />
            <Button title={submitting ? 'Submitting...' : 'Submit Leave'} onPress={handleApplyLeave} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={structureModalOpen} title="Create Salary Structure" onClose={() => setStructureModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Structure Name" value={ssForm.name} onChangeText={(v) => setSsForm((p) => ({ ...p, name: v }))} />
          <Input label="Basic Pay (INR)" keyboardType="numeric" value={ssForm.basicPay} onChangeText={(v) => setSsForm((p) => ({ ...p, basicPay: v }))} />
          <Input label="HRA (INR)" keyboardType="numeric" value={ssForm.hra} onChangeText={(v) => setSsForm((p) => ({ ...p, hra: v }))} />
          <Input label="PF Deduction (INR)" keyboardType="numeric" value={ssForm.pfDeduction} onChangeText={(v) => setSsForm((p) => ({ ...p, pfDeduction: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setStructureModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Structure'} onPress={handleCreateStructure} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={assignSalaryModalOpen} title="Assign Salary Structure" onClose={() => setAssignSalaryModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {employees.map((e) => (
              <Pressable key={e.id} onPress={() => setAssignForm((p) => ({ ...p, employeeId: e.id }))} style={[styles.chip, { borderColor: assignForm.employeeId === e.id ? theme.primary : theme.border, backgroundColor: assignForm.employeeId === e.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{e.first_name} {e.last_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {structures.map((s) => (
              <Pressable key={s.id} onPress={() => setAssignForm((p) => ({ ...p, salaryStructureId: s.id }))} style={[styles.chip, { borderColor: assignForm.salaryStructureId === s.id ? theme.primary : theme.border, backgroundColor: assignForm.salaryStructureId === s.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setAssignSalaryModalOpen(false)} />
            <Button title={submitting ? 'Assigning...' : 'Assign Salary'} onPress={handleAssignSalary} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={runPayrollModalOpen} title="Process Monthly Payroll" onClose={() => setRunPayrollModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Payroll Period (YYYY-MM)" value={runForm.periodMonth} onChangeText={(v) => setRunForm((p) => ({ ...p, periodMonth: v }))} />
          <Input label="Working Days" keyboardType="numeric" value={runForm.workingDays} onChangeText={(v) => setRunForm((p) => ({ ...p, workingDays: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setRunPayrollModalOpen(false)} />
            <Button title={submitting ? 'Processing...' : 'Run Payroll'} onPress={handleRunPayroll} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={loanModalOpen} title="Record Loan / Salary Advance" onClose={() => setLoanModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {employees.map((e) => (
              <Pressable key={e.id} onPress={() => setLoanForm((p) => ({ ...p, employeeId: e.id }))} style={[styles.chip, { borderColor: loanForm.employeeId === e.id ? theme.primary : theme.border, backgroundColor: loanForm.employeeId === e.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{e.first_name} {e.last_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Principal Amount (INR)" keyboardType="numeric" value={loanForm.principalAmount} onChangeText={(v) => setLoanForm((p) => ({ ...p, principalAmount: v }))} />
          <Input label="Monthly Deduction (INR)" keyboardType="numeric" value={loanForm.monthlyDeduction} onChangeText={(v) => setLoanForm((p) => ({ ...p, monthlyDeduction: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setLoanModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save'} onPress={handleAddLoan} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={!!payslipRecord} title="Employee Payslip" onClose={() => setPayslipRecord(null)}>
        {payslipRecord && (
          <View style={{ gap: SPACING.sm }}>
            <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 16, color: theme.text }}>
              {payslipRecord.first_name} {payslipRecord.last_name} ({payslipRecord.employee_code})
            </Text>
            <Text style={{ color: theme.textMuted }}>Paid Days: {payslipRecord.paid_days} / {payslipRecord.working_days}</Text>
            <Text style={{ color: theme.textMuted }}>Gross Salary: {formatINR(payslipRecord.gross_salary)}</Text>
            <Text style={{ color: theme.textMuted }}>Total Deductions: {formatINR(payslipRecord.total_deductions)}</Text>
            <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 18, color: theme.success }}>
              Net Payable: {formatINR(payslipRecord.net_payable)}
            </Text>
            <Button title="Close" onPress={() => setPayslipRecord(null)} />
          </View>
        )}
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

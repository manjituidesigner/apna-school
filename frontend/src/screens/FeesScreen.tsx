import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  BadgeIndianRupee,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Layers,
  Lock,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Unlock,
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

type FeeTab = 'overview' | 'structures' | 'invoices' | 'collect' | 'concessions' | 'cashier';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'PAID':
    case 'SUCCESS':
    case 'APPROVED':
    case 'ACTIVE':
    case 'OPEN':
      return 'success';
    case 'PARTIAL':
    case 'PENDING':
    case 'ISSUED':
      return 'warning';
    case 'OVERDUE':
    case 'REJECTED':
    case 'FAILED':
    case 'CANCELLED':
      return 'danger';
    case 'CLOSED':
    case 'WAIVED':
    case 'REVERSED':
      return 'neutral';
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

export function FeesScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token, user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<FeeTab>('overview');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('');
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Modals
  const [headModalOpen, setHeadModalOpen] = useState(false);
  const [structureModalOpen, setStructureModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [concessionModalOpen, setConcessionModalOpen] = useState(false);
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [cashierModalMode, setCashierModalMode] = useState<'open' | 'close' | null>(null);
  const [ledgerStudentId, setLedgerStudentId] = useState<string | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<any | null>(null);

  // Forms
  const [headForm, setHeadForm] = useState({
    name: '',
    code: '',
    category: 'ACADEMIC',
    isMandatory: true,
    isRecurring: true,
    isRefundable: false,
  });

  const [structureForm, setStructureForm] = useState({
    name: '',
    academicSessionId: '',
    classId: '',
    frequency: 'MONTHLY',
    installmentCount: '1',
    dueDay: '10',
    feeHeadId: '',
    amount: '',
  });

  const [assignForm, setAssignForm] = useState({
    feeStructureId: '',
    classId: '',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    generateInvoice: true,
  });

  const [collectForm, setCollectForm] = useState({
    studentId: '',
    invoiceId: '',
    amount: '',
    paymentMode: 'CASH',
    referenceNo: '',
    remarks: '',
  });

  const [concessionForm, setConcessionForm] = useState({
    studentId: '',
    amount: '',
    reason: '',
  });

  const [refundForm, setRefundForm] = useState({
    paymentId: '',
    amount: '',
    reason: '',
    notes: '',
  });

  const [cashierAmount, setCashierAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['fees', 'dashboard'],
    queryFn: () => apiRequest<any>('/school/fees/dashboard', { token }),
    enabled: !!token,
  });

  const headsQuery = useQuery({
    queryKey: ['fees', 'heads'],
    queryFn: () => apiRequest<any>('/school/fees/heads', { token }),
    enabled: !!token,
  });

  const structuresQuery = useQuery({
    queryKey: ['fees', 'structures'],
    queryFn: () => apiRequest<any>('/school/fees/structures', { token }),
    enabled: !!token,
  });

  const invoicesQuery = useQuery({
    queryKey: ['fees', 'invoices', invoiceStatusFilter],
    queryFn: () =>
      apiRequest<any>(
        `/school/fees/invoices${invoiceStatusFilter ? `?status=${encodeURIComponent(invoiceStatusFilter)}` : ''}`,
        { token },
      ),
    enabled: !!token,
  });

  const paymentsQuery = useQuery({
    queryKey: ['fees', 'payments'],
    queryFn: () => apiRequest<any>('/school/fees/payments', { token }),
    enabled: !!token,
  });

  const concessionsQuery = useQuery({
    queryKey: ['fees', 'concessions'],
    queryFn: () => apiRequest<any>('/school/fees/concessions', { token }),
    enabled: !!token,
  });

  const refundsQuery = useQuery({
    queryKey: ['fees', 'refunds'],
    queryFn: () => apiRequest<any>('/school/fees/refunds', { token }),
    enabled: !!token,
  });

  const cashierQuery = useQuery({
    queryKey: ['fees', 'cashier'],
    queryFn: () => apiRequest<any>('/school/fees/cashier/current', { token }),
    enabled: !!token,
  });

  const classesQuery = useQuery({
    queryKey: ['fees', 'classes'],
    queryFn: () => apiRequest<any>('/school/classes', { token }),
    enabled: !!token,
  });

  const sessionsQuery = useQuery({
    queryKey: ['fees', 'sessions'],
    queryFn: () => apiRequest<any>('/school/academic-sessions', { token }),
    enabled: !!token,
  });

  const studentsQuery = useQuery({
    queryKey: ['fees', 'students'],
    queryFn: () => apiRequest<any>('/school/students?limit=200', { token }),
    enabled: !!token,
  });

  const ledgerQuery = useQuery({
    queryKey: ['fees', 'ledger', ledgerStudentId],
    queryFn: () => apiRequest<any>(`/school/fees/students/${ledgerStudentId}/summary`, { token }),
    enabled: !!token && !!ledgerStudentId,
  });

  const invalidateFees = () => {
    qc.invalidateQueries({ queryKey: ['fees'] });
  };

  const stats = dashboardQuery.data?.stats || {};
  const recentPayments: any[] = dashboardQuery.data?.recentPayments || [];
  const modeDistribution: any[] = dashboardQuery.data?.modeDistribution || [];
  const heads: any[] = headsQuery.data?.heads || [];
  const structures: any[] = structuresQuery.data?.structures || [];
  const invoices: any[] = invoicesQuery.data?.invoices || [];
  const payments: any[] = paymentsQuery.data?.payments || [];
  const concessions: any[] = concessionsQuery.data?.concessions || [];
  const refunds: any[] = refundsQuery.data?.refunds || [];
  const activeCashier = cashierQuery.data?.activeSession || null;
  const recentCashierSessions: any[] = cashierQuery.data?.recentSessions || [];
  const classes: any[] = classesQuery.data?.classes || classesQuery.data?.data || [];
  const sessions: any[] = sessionsQuery.data?.sessions || sessionsQuery.data?.data || [];
  const students: any[] = studentsQuery.data?.students || studentsQuery.data?.data || [];

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const name = `${inv.first_name || ''} ${inv.last_name || ''}`.toLowerCase();
      return (
        name.includes(q) ||
        String(inv.invoice_number || '').toLowerCase().includes(q) ||
        String(inv.admission_number || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, invoiceSearch]);

  const studentInvoicesForCollect = useMemo(() => {
    if (!collectForm.studentId) return [];
    return invoices.filter(
      (i) => i.student_id === collectForm.studentId && Number(i.balance_amount || 0) > 0,
    );
  }, [invoices, collectForm.studentId]);

  const handleCreateHead = async () => {
    if (!headForm.name.trim() || !headForm.code.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Fee head name and code are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/fees/heads', { method: 'POST', token, body: headForm });
      toast.show({ type: 'success', title: 'Fee Head Created' });
      setHeadModalOpen(false);
      setHeadForm({ name: '', code: '', category: 'ACADEMIC', isMandatory: true, isRecurring: true, isRefundable: false });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create fee head.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStructure = async () => {
    if (!structureForm.name.trim() || !structureForm.academicSessionId || !structureForm.classId || !structureForm.feeHeadId || !structureForm.amount) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Name, session, class, fee head and amount are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/fees/structures', {
        method: 'POST',
        token,
        body: {
          name: structureForm.name.trim(),
          academicSessionId: structureForm.academicSessionId,
          classId: structureForm.classId,
          frequency: structureForm.frequency,
          installmentCount: Number(structureForm.installmentCount || 1),
          dueDay: Number(structureForm.dueDay || 10),
          items: [{ feeHeadId: structureForm.feeHeadId, amount: Number(structureForm.amount) }],
        },
      });
      toast.show({ type: 'success', title: 'Fee Structure Created' });
      setStructureModalOpen(false);
      setStructureForm({ name: '', academicSessionId: '', classId: '', frequency: 'MONTHLY', installmentCount: '1', dueDay: '10', feeHeadId: '', amount: '' });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create structure.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkAssign = async () => {
    if (!assignForm.feeStructureId || !assignForm.classId) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Select a fee structure and class.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/fees/assignments/bulk', {
        method: 'POST',
        token,
        body: assignForm,
      });
      toast.show({ type: 'success', title: 'Bulk Fee Assigned', message: `Assigned to ${res.assignedCount || 0} student(s).` });
      setAssignModalOpen(false);
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Bulk assignment failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCollectPayment = async () => {
    if (!collectForm.studentId || !collectForm.amount || Number(collectForm.amount) <= 0) {
      toast.show({ type: 'error', title: 'Invalid payment', message: 'Select student and enter a positive amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/fees/payments', {
        method: 'POST',
        token,
        body: {
          studentId: collectForm.studentId,
          invoiceId: collectForm.invoiceId || undefined,
          amount: Number(collectForm.amount),
          paymentMode: collectForm.paymentMode,
          referenceNo: collectForm.referenceNo || undefined,
          remarks: collectForm.remarks || undefined,
          idempotencyKey: `fee-${collectForm.studentId}-${Date.now()}`,
        },
      });
      toast.show({ type: 'success', title: 'Payment Collected', message: `Receipt ${res.payment?.receipt_number || ''}` });
      setCollectModalOpen(false);
      setCollectForm({ studentId: '', invoiceId: '', amount: '', paymentMode: 'CASH', referenceNo: '', remarks: '' });
      if (res.payment) setReceiptPayment(res.payment);
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Payment Failed', message: err?.message || 'Could not record payment.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateConcession = async () => {
    if (!concessionForm.studentId || !concessionForm.amount || !concessionForm.reason.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Student, amount and reason are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/fees/concessions', {
        method: 'POST',
        token,
        body: {
          studentId: concessionForm.studentId,
          amount: Number(concessionForm.amount),
          reason: concessionForm.reason.trim(),
        },
      });
      toast.show({ type: 'success', title: 'Concession Requested' });
      setConcessionModalOpen(false);
      setConcessionForm({ studentId: '', amount: '', reason: '' });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not request concession.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveConcession = async (id: string) => {
    try {
      await apiRequest(`/school/fees/concessions/${id}/approve`, { method: 'POST', token });
      toast.show({ type: 'success', title: 'Concession Approved' });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Approval failed.' });
    }
  };

  const handleCreateRefund = async () => {
    if (!refundForm.paymentId || !refundForm.amount || !refundForm.reason.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Payment, amount and reason are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/fees/refunds', {
        method: 'POST',
        token,
        body: {
          paymentId: refundForm.paymentId,
          amount: Number(refundForm.amount),
          reason: refundForm.reason.trim(),
          notes: refundForm.notes.trim() || undefined,
        },
      });
      toast.show({ type: 'success', title: 'Refund Requested' });
      setRefundModalOpen(false);
      setRefundForm({ paymentId: '', amount: '', reason: '', notes: '' });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not request refund.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveRefund = async (id: string) => {
    try {
      await apiRequest(`/school/fees/refunds/${id}/approve`, { method: 'POST', token });
      toast.show({ type: 'success', title: 'Refund Approved' });
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Approval failed.' });
    }
  };

  const handleCashierAction = async () => {
    setSubmitting(true);
    try {
      if (cashierModalMode === 'open') {
        await apiRequest('/school/fees/cashier/open', {
          method: 'POST',
          token,
          body: { openingCash: Number(cashierAmount || 0) },
        });
        toast.show({ type: 'success', title: 'Cashier Counter Opened' });
      } else if (cashierModalMode === 'close' && activeCashier) {
        await apiRequest('/school/fees/cashier/close', {
          method: 'POST',
          token,
          body: { sessionId: activeCashier.id, actualCash: Number(cashierAmount || 0) },
        });
        toast.show({ type: 'success', title: 'Cashier Counter Closed & Reconciled' });
      }
      setCashierModalMode(null);
      setCashierAmount('');
      invalidateFees();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Cashier action failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: FeeTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'structures', label: 'Heads & Structures' },
    { key: 'invoices', label: 'Invoices & Ledger' },
    { key: 'collect', label: 'Collect & Receipts' },
    { key: 'concessions', label: 'Concessions & Refunds' },
    { key: 'cashier', label: 'Cashier Counter' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '23.5%';

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Fees & Accounts</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Manage fee structures, student invoices, atomic collections, concessions, refunds, and daily cashier reconciliation.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title="Collect Fee"
            icon={<BadgeIndianRupee size={16} color="#fff" />}
            onPress={() => setCollectModalOpen(true)}
          />
          <Button
            title="Bulk Assign"
            variant="secondary"
            icon={<Users size={16} color={theme.text} />}
            onPress={() => setAssignModalOpen(true)}
          />
          <Button
            title="Export CSV"
            variant="outline"
            icon={<Download size={16} color={theme.primary} />}
            onPress={() => {
              downloadCsv(
                `apna-school-invoices-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Invoice #', 'Student', 'Admission #', 'Due Date', 'Net Amount', 'Paid', 'Balance', 'Status'],
                filteredInvoices.map((inv) => [
                  inv.invoice_number,
                  `${inv.first_name || ''} ${inv.last_name || ''}`.trim(),
                  inv.admission_number || '',
                  String(inv.due_date || '').slice(0, 10),
                  inv.net_amount,
                  inv.paid_amount,
                  inv.balance_amount,
                  inv.status,
                ]),
              );
              toast.show({ type: 'success', title: 'Exported', message: `${filteredInvoices.length} invoices exported.` });
            }}
          />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4].map((i) => (
            <View key={i} style={{ width: cardWidth }}>
              <Skeleton height={96} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}>
            <StatCard title="Total Fees Billed" value={formatINR(stats.totalBilled)} icon={<FileText size={20} color={theme.primary} />} tone="primary" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Total Collected" value={formatINR(stats.totalCollected)} icon={<CheckCircle2 size={20} color={theme.success} />} tone="success" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Total Outstanding" value={formatINR(stats.totalOutstanding)} icon={<Wallet size={20} color={theme.warning} />} tone="warning" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Overdue Amount" value={formatINR(stats.overdueAmount)} icon={<AlertTriangle size={20} color={theme.danger} />} tone="danger" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Today's Collection" value={formatINR(stats.todayCollection)} icon={<Banknote size={20} color={theme.success} />} tone="teal" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="This Month" value={formatINR(stats.monthCollection)} icon={<Calendar size={20} color={theme.primary} />} tone="purple" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Total Concessions" value={formatINR(stats.totalConcessions)} icon={<Percent size={20} color={theme.warning} />} tone="warning" />
          </View>
          <View style={{ width: cardWidth }}>
            <StatCard title="Total Refunds" value={formatINR(stats.totalRefunds)} icon={<ArrowDownLeft size={20} color={theme.danger} />} tone="danger" />
          </View>
        </View>
      )}

      {/* Sub-navigation Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
              style={[
                styles.tabPill,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.semiBold,
                  fontSize: 13,
                  color: active ? '#FFFFFF' : theme.text,
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <View style={{ gap: SPACING.lg }}>
          <View style={[styles.twoCol, { flexDirection: isMobile ? 'column' : 'row' }]}>
            <Card style={{ flex: 1, padding: SPACING.lg, gap: SPACING.md }}>
              <View style={styles.sectionHeader}>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Payment Mode Distribution</Text>
                <Badge label={`${modeDistribution.length} Modes`} tone="primary" />
              </View>
              {modeDistribution.length === 0 ? (
                <EmptyState title="No payments yet" description="Collected payments will break down by Cash, UPI, Bank, and Card here." />
              ) : (
                modeDistribution.map((m) => (
                  <View key={m.payment_mode} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{m.payment_mode}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{m.count} transaction(s)</Text>
                    </View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.success }}>{formatINR(m.total)}</Text>
                  </View>
                ))
              )}
            </Card>

            <Card style={{ flex: 1.4, padding: SPACING.lg, gap: SPACING.md }}>
              <View style={styles.sectionHeader}>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Recent Payment Transactions</Text>
                <Button title="View All" variant="ghost" size="sm" onPress={() => setActiveTab('collect')} />
              </View>
              {recentPayments.length === 0 ? (
                <EmptyState title="No recent payments" description="Record a fee payment to see live receipts and ledger updates." />
              ) : (
                recentPayments.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => setReceiptPayment(p)}
                    style={[styles.listRow, { borderColor: theme.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {p.first_name} {p.last_name} ({p.receipt_number})
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        {p.payment_mode} • {String(p.paid_at || '').slice(0, 10)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.success }}>{formatINR(p.amount)}</Text>
                      <Badge label={p.status || 'SUCCESS'} tone={statusTone(p.status)} />
                    </View>
                  </Pressable>
                ))
              )}
            </Card>
          </View>
        </View>
      )}

      {/* HEADS & STRUCTURES TAB */}
      {activeTab === 'structures' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Fee Heads</Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>Configurable tuition, transport, lab, and custom fee heads.</Text>
              </View>
              <Button title="Add Fee Head" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setHeadModalOpen(true)} />
            </View>
            {heads.length === 0 ? (
              <EmptyState title="No fee heads configured" description="Create your first fee head such as Tuition Fee or Admission Fee." />
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {heads.map((h) => (
                  <View key={h.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {h.name} <Text style={{ color: theme.textMuted }}>({h.code})</Text>
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        {h.category} • {h.is_mandatory ? 'Mandatory' : 'Optional'} • {h.is_recurring ? 'Recurring' : 'One-Time'}
                      </Text>
                    </View>
                    <Badge label={h.is_active ? 'ACTIVE' : 'INACTIVE'} tone={h.is_active ? 'success' : 'neutral'} />
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Fee Structures</Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>Class and session-wise fee plans ready for bulk student assignment.</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                <Button title="Create Structure" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setStructureModalOpen(true)} />
                <Button title="Bulk Assign" size="sm" variant="secondary" onPress={() => setAssignModalOpen(true)} />
              </View>
            </View>
            {structures.length === 0 ? (
              <EmptyState title="No fee structures" description="Create a fee structure and link fee heads with amounts." />
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {structures.map((s) => (
                  <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{s.name}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        {s.class_name || 'Class'} • {s.session_name || 'Session'} • {s.frequency} • Due day {s.due_day}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>{formatINR(s.total_amount)}</Text>
                      <Badge label={s.status || 'ACTIVE'} tone={statusTone(s.status)} />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      )}

      {/* INVOICES & LEDGER TAB */}
      {activeTab === 'invoices' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={[styles.sectionHeader, { flexWrap: 'wrap', gap: SPACING.sm }]}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Student Invoices & Ledger</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {['', 'ISSUED', 'PARTIAL', 'PAID', 'OVERDUE'].map((st) => (
                <Pressable
                  key={st || 'ALL'}
                  onPress={() => setInvoiceStatusFilter(st)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: invoiceStatusFilter === st ? theme.primaryLight : theme.surfaceMuted,
                      borderColor: invoiceStatusFilter === st ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONT_FAMILY.semiBold, color: invoiceStatusFilter === st ? theme.primary : theme.textMuted }}>
                    {st || 'ALL'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Input
            placeholder="Search by student name, admission #, or invoice #..."
            value={invoiceSearch}
            onChangeText={setInvoiceSearch}
            leftIcon={<Search size={16} color={theme.textMuted} />}
          />

          {filteredInvoices.length === 0 ? (
            <EmptyState title="No invoices found" description="Use Bulk Assign to generate student fee invoices for a class." />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {filteredInvoices.map((inv) => (
                <View key={inv.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {inv.first_name} {inv.last_name} • {inv.invoice_number}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Adm: {inv.admission_number || 'N/A'} • Due: {String(inv.due_date || '').slice(0, 10)} • Net: {formatINR(inv.net_amount)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: Number(inv.balance_amount) > 0 ? theme.danger : theme.success }}>
                        Bal: {formatINR(inv.balance_amount)}
                      </Text>
                      <Badge label={inv.status} tone={statusTone(inv.status)} />
                    </View>
                    <Button
                      title="Ledger"
                      size="sm"
                      variant="outline"
                      onPress={() => setLedgerStudentId(inv.student_id)}
                    />
                    {Number(inv.balance_amount) > 0 && (
                      <Button
                        title="Pay"
                        size="sm"
                        onPress={() => {
                          setCollectForm({
                            studentId: inv.student_id,
                            invoiceId: inv.id,
                            amount: String(inv.balance_amount),
                            paymentMode: 'CASH',
                            referenceNo: '',
                            remarks: '',
                          });
                          setCollectModalOpen(true);
                        }}
                      />
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* COLLECT & RECEIPTS TAB */}
      {activeTab === 'collect' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Payment Receipts</Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>All recorded fee payments with atomic invoice allocations.</Text>
            </View>
            <Button title="Collect Fee" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setCollectModalOpen(true)} />
          </View>
          {payments.length === 0 ? (
            <EmptyState title="No payment receipts" description="Click Collect Fee to record a student fee payment." />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {payments.map((p) => (
                <View key={p.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {p.receipt_number} • {p.first_name} {p.last_name}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {p.payment_mode} {p.reference_no ? `• Ref: ${p.reference_no}` : ''} • {String(p.paid_at || '').slice(0, 10)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.success }}>{formatINR(p.amount)}</Text>
                    <Button title="Receipt" size="sm" variant="outline" icon={<Receipt size={14} color={theme.primary} />} onPress={() => setReceiptPayment(p)} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* CONCESSIONS & REFUNDS TAB */}
      {activeTab === 'concessions' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Student Concessions & Waivers</Text>
              <Button title="Request Concession" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setConcessionModalOpen(true)} />
            </View>
            {concessions.length === 0 ? (
              <EmptyState title="No concessions" description="Request a scholarship, sibling discount, or fee waiver." />
            ) : (
              concessions.map((c) => (
                <View key={c.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {c.first_name} {c.last_name} • {formatINR(c.amount)}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.reason}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                    <Badge label={c.status} tone={statusTone(c.status)} />
                    {c.status === 'PENDING' && (
                      <Button title="Approve" size="sm" onPress={() => handleApproveConcession(c.id)} />
                    )}
                  </View>
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Fee Refunds & Reversals</Text>
              <Button title="Request Refund" size="sm" variant="secondary" icon={<Plus size={15} color={theme.text} />} onPress={() => setRefundModalOpen(true)} />
            </View>
            {refunds.length === 0 ? (
              <EmptyState title="No refund requests" description="Refunds are linked to verified payment receipts and require approval." />
            ) : (
              refunds.map((r) => (
                <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {r.refund_number} • {r.first_name} {r.last_name} • {formatINR(r.amount)}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{r.reason}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                    <Badge label={r.status} tone={statusTone(r.status)} />
                    {r.status === 'PENDING' && (
                      <Button title="Approve" size="sm" onPress={() => handleApproveRefund(r.id)} />
                    )}
                  </View>
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* CASHIER COUNTER TAB */}
      {activeTab === 'cashier' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Daily Cashier Counter</Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>Open a shift with opening cash and close with physical cash reconciliation.</Text>
              </View>
              {activeCashier ? (
                <Button
                  title="Close Counter"
                  variant="danger"
                  icon={<Lock size={15} color="#fff" />}
                  onPress={() => {
                    setCashierAmount(String(activeCashier.expected_cash || activeCashier.opening_cash || 0));
                    setCashierModalMode('close');
                  }}
                />
              ) : (
                <Button
                  title="Open Counter"
                  icon={<Unlock size={15} color="#fff" />}
                  onPress={() => {
                    setCashierAmount('0');
                    setCashierModalMode('open');
                  }}
                />
              )}
            </View>

            {activeCashier ? (
              <View style={[styles.listRow, { borderColor: theme.success, backgroundColor: theme.surfaceMuted }]}>
                <View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>Active Shift Open</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Opened: {String(activeCashier.opened_at || '').slice(0, 16).replace('T', ' ')} • Opening Cash: {formatINR(activeCashier.opening_cash)}
                  </Text>
                </View>
                <Badge label="OPEN" tone="success" />
              </View>
            ) : (
              <EmptyState title="No active cashier shift" description="Open a cashier session before collecting cash at the counter." />
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Recent Cashier Sessions</Text>
            {recentCashierSessions.length === 0 ? (
              <EmptyState title="No previous sessions" description="Closed cashier shifts and variance reports appear here." />
            ) : (
              recentCashierSessions.map((s) => (
                <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      Opening: {formatINR(s.opening_cash)} • Expected: {formatINR(s.expected_cash)}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Actual: {s.actual_cash != null ? formatINR(s.actual_cash) : '—'} • Variance: {s.variance != null ? formatINR(s.variance) : '—'}
                    </Text>
                  </View>
                  <Badge label={s.status} tone={statusTone(s.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* MODAL: ADD FEE HEAD */}
      <ModalDialog visible={headModalOpen} title="Create Fee Head" onClose={() => setHeadModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Fee Head Name" placeholder="e.g., Tuition Fee" value={headForm.name} onChangeText={(v) => setHeadForm((p) => ({ ...p, name: v }))} />
          <Input label="Unique Code" placeholder="e.g., TUITION" value={headForm.code} onChangeText={(v) => setHeadForm((p) => ({ ...p, code: v.toUpperCase() }))} />
          <Input label="Category" placeholder="ACADEMIC / TRANSPORT / EXAM" value={headForm.category} onChangeText={(v) => setHeadForm((p) => ({ ...p, category: v.toUpperCase() }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setHeadModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Create Fee Head'} onPress={handleCreateHead} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: CREATE FEE STRUCTURE */}
      <ModalDialog visible={structureModalOpen} title="Create Fee Structure" onClose={() => setStructureModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Structure Name" placeholder="e.g., Class 1 Monthly Plan 2026-27" value={structureForm.name} onChangeText={(v) => setStructureForm((p) => ({ ...p, name: v }))} />
          <Text style={styles.selectLabel(theme.text)}>Academic Session</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {sessions.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setStructureForm((p) => ({ ...p, academicSessionId: s.id }))}
                style={[styles.chip, { borderColor: structureForm.academicSessionId === s.id ? theme.primary : theme.border, backgroundColor: structureForm.academicSessionId === s.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.selectLabel(theme.text)}>Class</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {classes.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setStructureForm((p) => ({ ...p, classId: c.id }))}
                style={[styles.chip, { borderColor: structureForm.classId === c.id ? theme.primary : theme.border, backgroundColor: structureForm.classId === c.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.selectLabel(theme.text)}>Fee Head</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {heads.map((h) => (
              <Pressable
                key={h.id}
                onPress={() => setStructureForm((p) => ({ ...p, feeHeadId: h.id }))}
                style={[styles.chip, { borderColor: structureForm.feeHeadId === h.id ? theme.primary : theme.border, backgroundColor: structureForm.feeHeadId === h.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{h.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Input label="Amount (INR)" keyboardType="numeric" placeholder="e.g., 2500" value={structureForm.amount} onChangeText={(v) => setStructureForm((p) => ({ ...p, amount: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setStructureModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Create Structure'} onPress={handleCreateStructure} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: BULK ASSIGN */}
      <ModalDialog visible={assignModalOpen} title="Bulk Assign Fee & Generate Invoices" onClose={() => setAssignModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Fee Structure</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {structures.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setAssignForm((p) => ({ ...p, feeStructureId: s.id, classId: s.class_id || p.classId }))}
                style={[styles.chip, { borderColor: assignForm.feeStructureId === s.id ? theme.primary : theme.border, backgroundColor: assignForm.feeStructureId === s.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.selectLabel(theme.text)}>Select Class</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {classes.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setAssignForm((p) => ({ ...p, classId: c.id }))}
                style={[styles.chip, { borderColor: assignForm.classId === c.id ? theme.primary : theme.border, backgroundColor: assignForm.classId === c.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Input label="Invoice Due Date (YYYY-MM-DD)" value={assignForm.dueDate} onChangeText={(v) => setAssignForm((p) => ({ ...p, dueDate: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setAssignModalOpen(false)} />
            <Button title={submitting ? 'Assigning...' : 'Assign & Generate Invoices'} onPress={handleBulkAssign} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: COLLECT PAYMENT */}
      <ModalDialog visible={collectModalOpen} title="Collect Fee Payment" onClose={() => setCollectModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Student</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {students.slice(0, 40).map((st) => (
              <Pressable
                key={st.id}
                onPress={() => setCollectForm((p) => ({ ...p, studentId: st.id, invoiceId: '' }))}
                style={[styles.chip, { borderColor: collectForm.studentId === st.id ? theme.primary : theme.border, backgroundColor: collectForm.studentId === st.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{st.first_name || st.firstName} {st.last_name || st.lastName}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {studentInvoicesForCollect.length > 0 && (
            <>
              <Text style={styles.selectLabel(theme.text)}>Optional Specific Invoice (FIFO if unselected)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {studentInvoicesForCollect.map((inv) => (
                  <Pressable
                    key={inv.id}
                    onPress={() => setCollectForm((p) => ({ ...p, invoiceId: inv.id, amount: String(inv.balance_amount) }))}
                    style={[styles.chip, { borderColor: collectForm.invoiceId === inv.id ? theme.primary : theme.border, backgroundColor: collectForm.invoiceId === inv.id ? theme.primaryLight : theme.surface }]}
                  >
                    <Text style={{ fontSize: 12, color: theme.text }}>{inv.invoice_number} ({formatINR(inv.balance_amount)})</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          )}

          <Input label="Amount (INR)" keyboardType="numeric" placeholder="e.g., 2500" value={collectForm.amount} onChangeText={(v) => setCollectForm((p) => ({ ...p, amount: v }))} />

          <Text style={styles.selectLabel(theme.text)}>Payment Mode</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'].map((mode) => (
              <Pressable
                key={mode}
                onPress={() => setCollectForm((p) => ({ ...p, paymentMode: mode }))}
                style={[styles.chip, { borderColor: collectForm.paymentMode === mode ? theme.primary : theme.border, backgroundColor: collectForm.paymentMode === mode ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{mode}</Text>
              </Pressable>
            ))}
          </View>

          <Input label="Reference / UTR / Cheque # (Optional)" value={collectForm.referenceNo} onChangeText={(v) => setCollectForm((p) => ({ ...p, referenceNo: v }))} />
          <Input label="Remarks (Optional)" value={collectForm.remarks} onChangeText={(v) => setCollectForm((p) => ({ ...p, remarks: v }))} />

          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setCollectModalOpen(false)} />
            <Button title={submitting ? 'Processing...' : 'Record Payment'} onPress={handleCollectPayment} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: REQUEST CONCESSION */}
      <ModalDialog visible={concessionModalOpen} title="Request Fee Concession" onClose={() => setConcessionModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Student</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {students.slice(0, 40).map((st) => (
              <Pressable
                key={st.id}
                onPress={() => setConcessionForm((p) => ({ ...p, studentId: st.id }))}
                style={[styles.chip, { borderColor: concessionForm.studentId === st.id ? theme.primary : theme.border, backgroundColor: concessionForm.studentId === st.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{st.first_name || st.firstName} {st.last_name || st.lastName}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Concession Amount (INR)" keyboardType="numeric" value={concessionForm.amount} onChangeText={(v) => setConcessionForm((p) => ({ ...p, amount: v }))} />
          <Input label="Reason" placeholder="e.g., Sibling Discount / Merit Scholarship" value={concessionForm.reason} onChangeText={(v) => setConcessionForm((p) => ({ ...p, reason: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setConcessionModalOpen(false)} />
            <Button title={submitting ? 'Submitting...' : 'Submit Request'} onPress={handleCreateConcession} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: REQUEST REFUND */}
      <ModalDialog visible={refundModalOpen} title="Request Fee Refund" onClose={() => setRefundModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Payment Receipt</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {payments.slice(0, 30).map((p) => (
              <Pressable
                key={p.id}
                onPress={() => setRefundForm((f) => ({ ...f, paymentId: p.id, amount: String(p.amount) }))}
                style={[styles.chip, { borderColor: refundForm.paymentId === p.id ? theme.primary : theme.border, backgroundColor: refundForm.paymentId === p.id ? theme.primaryLight : theme.surface }]}
              >
                <Text style={{ fontSize: 12, color: theme.text }}>{p.receipt_number} ({formatINR(p.amount)})</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Refund Amount (INR)" keyboardType="numeric" value={refundForm.amount} onChangeText={(v) => setRefundForm((p) => ({ ...p, amount: v }))} />
          <Input label="Reason" placeholder="e.g., Duplicate Payment / Withdrawal" value={refundForm.reason} onChangeText={(v) => setRefundForm((p) => ({ ...p, reason: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setRefundModalOpen(false)} />
            <Button title={submitting ? 'Submitting...' : 'Submit Refund'} onPress={handleCreateRefund} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: CASHIER OPEN / CLOSE */}
      <ModalDialog
        visible={!!cashierModalMode}
        title={cashierModalMode === 'open' ? 'Open Cashier Counter' : 'Close & Reconcile Cashier Counter'}
        onClose={() => setCashierModalMode(null)}
      >
        <View style={{ gap: SPACING.md }}>
          <Input
            label={cashierModalMode === 'open' ? 'Opening Cash Balance (INR)' : 'Actual Physical Cash Count (INR)'}
            keyboardType="numeric"
            value={cashierAmount}
            onChangeText={setCashierAmount}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setCashierModalMode(null)} />
            <Button title={submitting ? 'Saving...' : cashierModalMode === 'open' ? 'Open Shift' : 'Close Shift'} onPress={handleCashierAction} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: STUDENT LEDGER */}
      <ModalDialog visible={!!ledgerStudentId} title="Student Fee Ledger" onClose={() => setLedgerStudentId(null)}>
        {ledgerQuery.isLoading ? (
          <Skeleton height={160} />
        ) : (
          <View style={{ gap: SPACING.md }}>
            <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>Ledger Entries</Text>
            {(ledgerQuery.data?.ledger || []).length === 0 ? (
              <EmptyState title="No ledger entries" description="Invoices and payments for this student will appear here." />
            ) : (
              (ledgerQuery.data?.ledger || []).map((entry: any) => (
                <View key={entry.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{entry.entry_type}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{entry.description || String(entry.created_at).slice(0, 10)}</Text>
                  </View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: entry.entry_type === 'PAYMENT' ? theme.success : theme.text }}>
                    {entry.entry_type === 'PAYMENT' ? `- ${formatINR(entry.credit_amount)}` : `+ ${formatINR(entry.debit_amount)}`}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </ModalDialog>

      {/* MODAL: PAYMENT RECEIPT */}
      <ModalDialog visible={!!receiptPayment} title="Official Fee Receipt" onClose={() => setReceiptPayment(null)}>
        {receiptPayment && (
          <View style={{ gap: SPACING.md }}>
            <View style={{ padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1, borderColor: theme.border, gap: 6 }}>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 16, color: theme.text }}>
                Receipt #: {receiptPayment.receipt_number}
              </Text>
              <Text style={{ color: theme.textMuted }}>
                Student: {receiptPayment.first_name || ''} {receiptPayment.last_name || ''}
              </Text>
              <Text style={{ color: theme.textMuted }}>Mode: {receiptPayment.payment_mode}</Text>
              <Text style={{ color: theme.textMuted }}>Date: {String(receiptPayment.paid_at || '').slice(0, 19).replace('T', ' ')}</Text>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 18, color: theme.success, marginTop: 4 }}>
                Amount Paid: {formatINR(receiptPayment.amount)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button title="Close" onPress={() => setReceiptPayment(null)} />
            </View>
          </View>
        )}
      </ModalDialog>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  tabPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  twoCol: {
    gap: SPACING.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  selectLabel: (color: string) => ({
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
    color,
  }) as any,
});

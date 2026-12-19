import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  Barcode,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Layers,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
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

type LibraryTab = 'overview' | 'catalog' | 'circulation' | 'members' | 'fines' | 'digital' | 'operations';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'AVAILABLE':
    case 'GOOD':
    case 'PAID':
    case 'RETURNED':
    case 'APPROVED':
    case 'FULFILLED':
      return 'success';
    case 'ISSUED':
    case 'WAITING':
    case 'READY_FOR_PICKUP':
    case 'PENDING':
    case 'IN_PROGRESS':
    case 'ORDERED':
      return 'warning';
    case 'OVERDUE':
    case 'LOST':
    case 'DAMAGED':
    case 'SUSPENDED':
    case 'CANCELLED':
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

export function LibraryScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<LibraryTab>('overview');
  const [bookSearch, setBookSearch] = useState('');
  const [scanCode, setScanCode] = useState('');
  const [scannedCopy, setScannedCopy] = useState<any | null>(null);

  // Modals
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bulkCopiesModalOpen, setBulkCopiesModalOpen] = useState(false);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [waiveFineTarget, setWaiveFineTarget] = useState<any | null>(null);
  const [barcodeCopy, setBarcodeCopy] = useState<any | null>(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [digitalModalOpen, setDigitalModalOpen] = useState(false);

  // Forms
  const [bookForm, setBookForm] = useState({
    title: '',
    isbn13: '',
    authorName: '',
    categoryName: '',
    language: 'English',
    shelfLocation: '',
    rackNumber: '',
    purchasePrice: '',
    initialCopies: '1',
  });

  const [bulkCopyForm, setBulkCopyForm] = useState({ bookId: '', quantity: '5', shelfLocation: '' });
  const [issueForm, setIssueForm] = useState({ memberId: '', copyId: '', remarks: '' });
  const [returnForm, setReturnForm] = useState({ loanId: '', accessionOrBarcode: '', returnCondition: 'GOOD', remarks: '' });
  const [memberForm, setMemberForm] = useState({ memberType: 'STUDENT', fullName: '', classSectionLabel: '', contactPhone: '' });
  const [policyForm, setPolicyForm] = useState({
    memberType: 'STUDENT',
    maxBooks: '3',
    issueDays: '14',
    maxRenewals: '2',
    graceDays: '2',
    finePerDay: '5',
    maxFineCap: '200',
  });
  const [reservationForm, setReservationForm] = useState({ bookId: '', memberId: '', remarks: '' });
  const [waiveReason, setWaiveReason] = useState('');
  const [auditForm, setAuditForm] = useState({ title: '', scopeType: 'FULL_LIBRARY', notes: '' });
  const [digitalForm, setDigitalForm] = useState({ title: '', authorName: '', resourceType: 'PDF', resourceUrl: '', accessScope: 'ALL_MEMBERS' });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['library', 'dashboard'],
    queryFn: () => apiRequest<any>('/school/library/dashboard', { token }),
    enabled: !!token,
  });
  const booksQuery = useQuery({
    queryKey: ['library', 'books', bookSearch],
    queryFn: () => apiRequest<any>(`/school/library/books${bookSearch ? `?search=${encodeURIComponent(bookSearch)}` : ''}`, { token }),
    enabled: !!token,
  });
  const copiesQuery = useQuery({
    queryKey: ['library', 'copies'],
    queryFn: () => apiRequest<any>('/school/library/copies', { token }),
    enabled: !!token,
  });
  const membersQuery = useQuery({
    queryKey: ['library', 'members'],
    queryFn: () => apiRequest<any>('/school/library/members', { token }),
    enabled: !!token,
  });
  const loansQuery = useQuery({
    queryKey: ['library', 'loans'],
    queryFn: () => apiRequest<any>('/school/library/loans', { token }),
    enabled: !!token,
  });
  const reservationsQuery = useQuery({
    queryKey: ['library', 'reservations'],
    queryFn: () => apiRequest<any>('/school/library/reservations', { token }),
    enabled: !!token,
  });
  const finesQuery = useQuery({
    queryKey: ['library', 'fines'],
    queryFn: () => apiRequest<any>('/school/library/fines', { token }),
    enabled: !!token,
  });
  const policiesQuery = useQuery({
    queryKey: ['library', 'policies'],
    queryFn: () => apiRequest<any>('/school/library/policies', { token }),
    enabled: !!token,
  });
  const auditsQuery = useQuery({
    queryKey: ['library', 'audits'],
    queryFn: () => apiRequest<any>('/school/library/stock-audits', { token }),
    enabled: !!token,
  });
  const digitalQuery = useQuery({
    queryKey: ['library', 'digital'],
    queryFn: () => apiRequest<any>('/school/library/digital-resources', { token }),
    enabled: !!token,
  });

  const invalidateLibrary = () => qc.invalidateQueries({ queryKey: ['library'] });

  const stats = dashboardQuery.data?.stats || {};
  const categoryDistribution: any[] = dashboardQuery.data?.categoryDistribution || [];
  const recentLoans: any[] = dashboardQuery.data?.recentLoans || [];
  const overdueLoans: any[] = dashboardQuery.data?.overdueLoans || [];
  const books: any[] = booksQuery.data?.books || [];
  const copies: any[] = copiesQuery.data?.copies || [];
  const availableCopies = useMemo(() => copies.filter((c) => c.availability_status === 'AVAILABLE'), [copies]);
  const members: any[] = membersQuery.data?.members || [];
  const loans: any[] = loansQuery.data?.loans || [];
  const reservations: any[] = reservationsQuery.data?.reservations || [];
  const fines: any[] = finesQuery.data?.fines || [];
  const audits: any[] = auditsQuery.data?.audits || [];
  const digitalResources: any[] = digitalQuery.data?.resources || [];

  const handleScanLookup = async () => {
    if (!scanCode.trim()) return;
    try {
      const res = await apiRequest<any>(`/school/library/copies/scan/${encodeURIComponent(scanCode.trim())}`, { token });
      setScannedCopy(res.copy);
    } catch (err: any) {
      setScannedCopy(null);
      toast.show({ type: 'error', title: 'Not Found', message: err?.message || 'No matching copy in school inventory.' });
    }
  };

  const handleAddBook = async () => {
    if (!bookForm.title.trim()) {
      toast.show({ type: 'error', title: 'Missing title', message: 'Book title is required.' });
      return;
    }
    setSubmitting(true);
    try {
      let categoryId: string | undefined;
      let authorId: string | undefined;
      if (bookForm.categoryName.trim()) {
        const c = await apiRequest<any>('/school/library/categories', { method: 'POST', token, body: { name: bookForm.categoryName.trim() } });
        categoryId = c.category?.id;
      }
      if (bookForm.authorName.trim()) {
        const a = await apiRequest<any>('/school/library/authors', { method: 'POST', token, body: { name: bookForm.authorName.trim() } });
        authorId = a.author?.id;
      }
      await apiRequest('/school/library/books', {
        method: 'POST',
        token,
        body: {
          title: bookForm.title.trim(),
          isbn13: bookForm.isbn13.trim() || undefined,
          categoryId,
          authorId,
          language: bookForm.language || 'English',
          shelfLocation: bookForm.shelfLocation || undefined,
          rackNumber: bookForm.rackNumber || undefined,
          purchasePrice: Number(bookForm.purchasePrice || 0),
          initialCopies: Number(bookForm.initialCopies || 1),
        },
      });
      toast.show({ type: 'success', title: 'Book Added to Catalog' });
      setBookModalOpen(false);
      setBookForm({ title: '', isbn13: '', authorName: '', categoryName: '', language: 'English', shelfLocation: '', rackNumber: '', purchasePrice: '', initialCopies: '1' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add book.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkCopies = async () => {
    if (!bulkCopyForm.bookId) {
      toast.show({ type: 'error', title: 'Select Book', message: 'Please select a book title.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/library/copies/bulk', {
        method: 'POST',
        token,
        body: {
          bookId: bulkCopyForm.bookId,
          quantity: Number(bulkCopyForm.quantity || 1),
          shelfLocation: bulkCopyForm.shelfLocation || undefined,
        },
      });
      toast.show({ type: 'success', title: 'Copies Generated', message: `${res.copies?.length || 0} physical copies added.` });
      setBulkCopiesModalOpen(false);
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Bulk copy creation failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueBook = async () => {
    if (!issueForm.memberId || !issueForm.copyId) {
      toast.show({ type: 'error', title: 'Missing selection', message: 'Select both a library member and an available copy.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/library/issue', {
        method: 'POST',
        token,
        body: { ...issueForm, idempotencyKey: `iss-${issueForm.memberId}-${issueForm.copyId}-${Date.now()}` },
      });
      toast.show({ type: 'success', title: 'Book Issued', message: `Issue #: ${res.loan?.issue_number}` });
      setIssueModalOpen(false);
      setIssueForm({ memberId: '', copyId: '', remarks: '' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Issue Blocked', message: err?.message || 'Could not issue book.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnBook = async () => {
    if (!returnForm.loanId && !returnForm.accessionOrBarcode.trim()) {
      toast.show({ type: 'error', title: 'Missing book', message: 'Select a loan or enter an accession/barcode.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/library/returns', {
        method: 'POST',
        token,
        body: {
          loanId: returnForm.loanId || undefined,
          accessionOrBarcode: returnForm.accessionOrBarcode.trim() || undefined,
          returnCondition: returnForm.returnCondition,
          remarks: returnForm.remarks || undefined,
        },
      });
      toast.show({
        type: 'success',
        title: 'Book Returned',
        message: res.fine ? `Overdue fine generated: ${formatINR(res.fine.amount)}` : 'Inventory updated cleanly.',
      });
      setReturnModalOpen(false);
      setReturnForm({ loanId: '', accessionOrBarcode: '', returnCondition: 'GOOD', remarks: '' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Return Failed', message: err?.message || 'Could not process return.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRenewLoan = async (loanId: string) => {
    try {
      await apiRequest('/school/library/renewals', { method: 'POST', token, body: { loanId } });
      toast.show({ type: 'success', title: 'Loan Renewed' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Renewal Denied', message: err?.message || 'Cannot renew this loan.' });
    }
  };

  const handleAddMember = async () => {
    if (!memberForm.fullName.trim()) {
      toast.show({ type: 'error', title: 'Name required', message: 'Enter member full name.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/library/members', { method: 'POST', token, body: memberForm });
      toast.show({ type: 'success', title: 'Library Member Registered' });
      setMemberModalOpen(false);
      setMemberForm({ memberType: 'STUDENT', fullName: '', classSectionLabel: '', contactPhone: '' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not register member.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoSyncStudents = async () => {
    try {
      const res = await apiRequest<any>('/school/library/members/auto-sync-students', { method: 'POST', token });
      toast.show({ type: 'success', title: 'Students Synced', message: `Registered ${res.syncedCount || 0} student member(s).` });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Sync Failed', message: err?.message || 'Could not sync students.' });
    }
  };

  const handleSavePolicy = async () => {
    setSubmitting(true);
    try {
      await apiRequest('/school/library/policies', {
        method: 'PUT',
        token,
        body: {
          memberType: policyForm.memberType,
          maxBooks: Number(policyForm.maxBooks),
          maxReservations: 2,
          issueDays: Number(policyForm.issueDays),
          maxRenewals: Number(policyForm.maxRenewals),
          graceDays: Number(policyForm.graceDays),
          finePerDay: Number(policyForm.finePerDay),
          maxFineCap: Number(policyForm.maxFineCap),
        },
      });
      toast.show({ type: 'success', title: 'Borrowing Policy Updated' });
      setPolicyModalOpen(false);
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not save policy.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateReservation = async () => {
    if (!reservationForm.bookId || !reservationForm.memberId) {
      toast.show({ type: 'error', title: 'Missing selection', message: 'Select both a book and a member.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/library/reservations', { method: 'POST', token, body: reservationForm });
      toast.show({ type: 'success', title: 'Reservation Queued' });
      setReservationModalOpen(false);
      setReservationForm({ bookId: '', memberId: '', remarks: '' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create reservation.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayFine = async (fineId: string) => {
    try {
      await apiRequest(`/school/library/fines/${fineId}/pay`, { method: 'POST', token, body: { paymentMode: 'CASH' } });
      toast.show({ type: 'success', title: 'Fine Collected' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not collect fine.' });
    }
  };

  const handleWaiveFine = async () => {
    if (!waiveFineTarget || waiveReason.trim().length < 3) {
      toast.show({ type: 'error', title: 'Reason required', message: 'Provide a waiver reason.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/school/library/fines/${waiveFineTarget.id}/waive`, {
        method: 'POST',
        token,
        body: { waiverReason: waiveReason.trim() },
      });
      toast.show({ type: 'success', title: 'Fine Waived' });
      setWaiveFineTarget(null);
      setWaiveReason('');
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not waive fine.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartAudit = async () => {
    if (!auditForm.title.trim()) {
      toast.show({ type: 'error', title: 'Title required', message: 'Enter stock audit title.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/library/stock-audits', { method: 'POST', token, body: auditForm });
      toast.show({ type: 'success', title: 'Stock Verification Started' });
      setAuditModalOpen(false);
      setAuditForm({ title: '', scopeType: 'FULL_LIBRARY', notes: '' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not start audit.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDigital = async () => {
    if (!digitalForm.title.trim() || !digitalForm.resourceUrl.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Title and resource URL are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/library/digital-resources', { method: 'POST', token, body: digitalForm });
      toast.show({ type: 'success', title: 'Digital Resource Added' });
      setDigitalModalOpen(false);
      setDigitalForm({ title: '', authorName: '', resourceType: 'PDF', resourceUrl: '', accessScope: 'ALL_MEMBERS' });
      invalidateLibrary();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add digital resource.' });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: LibraryTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'catalog', label: 'Catalog & Copies' },
    { key: 'circulation', label: 'Issue & Return' },
    { key: 'members', label: 'Members & Policies' },
    { key: 'fines', label: 'Reservations & Fines' },
    { key: 'digital', label: 'Digital Library' },
    { key: 'operations', label: 'Audits & Reports' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '18.8%';

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Library Management</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Manage book catalog, physical copies, barcode/QR labels, issue & return circulation, reservations, fines, and stock audits.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Add Book" icon={<Plus size={16} color="#fff" />} onPress={() => setBookModalOpen(true)} />
          <Button title="Issue Book" variant="secondary" icon={<ArrowLeftRight size={16} color={theme.text} />} onPress={() => setIssueModalOpen(true)} />
          <Button title="Return Book" variant="outline" icon={<CheckCircle2 size={16} color={theme.primary} />} onPress={() => setReturnModalOpen(true)} />
        </View>
      </View>

      {/* 10 KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ width: cardWidth }}>
              <Skeleton height={92} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Book Titles" value={String(stats.totalBooks ?? 0)} icon={<BookOpen size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Total Copies" value={String(stats.totalCopies ?? 0)} icon={<Layers size={18} color={theme.primary} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Available Copies" value={String(stats.availableCopies ?? 0)} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Currently Issued" value={String(stats.currentlyIssued ?? 0)} icon={<BookMarked size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Reserved" value={String(stats.reservedBooks ?? 0)} icon={<Clock size={18} color={theme.primary} />} tone="purple" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Overdue Books" value={String(stats.overdueBooks ?? 0)} icon={<AlertTriangle size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Lost Books" value={String(stats.lostBooks ?? 0)} icon={<Archive size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Damaged Books" value={String(stats.damagedBooks ?? 0)} icon={<AlertTriangle size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Members" value={String(stats.activeMembers ?? 0)} icon={<Users size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending Fines" value={formatINR(stats.outstandingFines)} icon={<Wallet size={18} color={theme.danger} />} tone="danger" /></View>
        </View>
      )}

      {/* Quick Barcode / Accession Scanner Bar */}
      <Card style={{ padding: SPACING.md, gap: SPACING.sm }}>
        <View style={{ flexDirection: isMobile ? 'column' : 'row', gap: SPACING.sm, alignItems: isMobile ? 'stretch' : 'center' }}>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="Scan or enter Accession # / Barcode (e.g. LIB-2026-000001)..."
              value={scanCode}
              onChangeText={setScanCode}
              leftIcon={<Barcode size={16} color={theme.textMuted} />}
            />
          </View>
          <Button title="Lookup Copy" icon={<Search size={15} color="#fff" />} onPress={handleScanLookup} />
        </View>
        {scannedCopy && (
          <View style={[styles.listRow, { borderColor: theme.primary, backgroundColor: theme.surfaceMuted }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                {scannedCopy.book_title} ({scannedCopy.accession_number})
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                Barcode: {scannedCopy.barcode} • Condition: {scannedCopy.condition_status}
                {scannedCopy.borrower_name ? ` • Issued to ${scannedCopy.borrower_name} (Due ${String(scannedCopy.due_date).slice(0, 10)})` : ''}
              </Text>
            </View>
            <Badge label={scannedCopy.availability_status} tone={statusTone(scannedCopy.availability_status)} />
          </View>
        )}
      </Card>

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
              style={[styles.tabPill, { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.border }]}
            >
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: active ? '#FFFFFF' : theme.text }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <View style={[styles.twoCol, { flexDirection: isMobile ? 'column' : 'row' }]}>
          <Card style={{ flex: 1, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Category Distribution</Text>
            {categoryDistribution.length === 0 ? (
              <EmptyState title="No books cataloged" description="Add books with categories to see distribution." />
            ) : (
              categoryDistribution.map((c) => (
                <View key={c.category} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{c.category}</Text>
                  <Badge label={`${c.count} Title(s)`} tone="primary" />
                </View>
              ))
            )}
          </Card>

          <Card style={{ flex: 1.4, padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Overdue & Recent Loans</Text>
              <Button title="Circulation" size="sm" variant="ghost" onPress={() => setActiveTab('circulation')} />
            </View>
            {overdueLoans.length > 0 && (
              <View style={{ gap: SPACING.xs }}>
                <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color: theme.danger }}>OVERDUE ALERTS</Text>
                {overdueLoans.map((l) => (
                  <View key={l.id} style={[styles.listRow, { borderColor: theme.danger }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{l.book_title} ({l.accession_number})</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{l.member_name} • {l.overdue_days} day(s) overdue</Text>
                    </View>
                    <Badge label="OVERDUE" tone="danger" />
                  </View>
                ))}
              </View>
            )}
            {recentLoans.length === 0 ? (
              <EmptyState title="No circulation history" description="Issue a book to see active loans." />
            ) : (
              recentLoans.map((l) => (
                <View key={l.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{l.book_title} ({l.issue_number})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{l.member_name} • Due {String(l.due_date).slice(0, 10)}</Text>
                  </View>
                  <Badge label={l.status} tone={statusTone(l.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* CATALOG & COPIES TAB */}
      {activeTab === 'catalog' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Book Catalog</Text>
              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                <Button title="Add Book" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setBookModalOpen(true)} />
                <Button title="Bulk Copies" size="sm" variant="secondary" onPress={() => setBulkCopiesModalOpen(true)} />
              </View>
            </View>
            <Input placeholder="Search by title, ISBN, or author..." value={bookSearch} onChangeText={setBookSearch} leftIcon={<Search size={16} color={theme.textMuted} />} />
            {books.length === 0 ? (
              <EmptyState title="No books found" description="Add your first book title to start building the school library." />
            ) : (
              books.map((b) => (
                <View key={b.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{b.title}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {b.author_name || 'Unknown Author'} • {b.category_name || 'General'} {b.isbn13 ? `• ISBN ${b.isbn13}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>
                      {b.available_copies}/{b.total_copies} Avail
                    </Text>
                    <Badge label={b.status} tone={statusTone(b.status)} />
                  </View>
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Physical Copies & Barcodes</Text>
            {copies.length === 0 ? (
              <EmptyState title="No physical copies" description="Add copies when creating a book or via Bulk Copies." />
            ) : (
              copies.slice(0, 50).map((cp) => (
                <View key={cp.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {cp.accession_number} • {cp.book_title}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Barcode: {cp.barcode} • Condition: {cp.condition_status}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                    <Badge label={cp.availability_status} tone={statusTone(cp.availability_status)} />
                    <Button title="Label" size="sm" variant="outline" icon={<QrCode size={14} color={theme.primary} />} onPress={() => setBarcodeCopy(cp)} />
                  </View>
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* CIRCULATION TAB */}
      {activeTab === 'circulation' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Book Loans (Issue / Return / Renew)</Text>
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <Button title="Issue Book" size="sm" onPress={() => setIssueModalOpen(true)} />
              <Button title="Return Book" size="sm" variant="secondary" onPress={() => setReturnModalOpen(true)} />
            </View>
          </View>
          {loans.length === 0 ? (
            <EmptyState title="No loans recorded" description="Use Issue Book to lend a physical copy to an active library member." />
          ) : (
            loans.map((l) => (
              <View key={l.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1, minWidth: 220 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {l.issue_number} • {l.book_title} ({l.accession_number})
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {l.member_name} ({l.member_number}) • Issued {String(l.issue_date).slice(0, 10)} • Due {String(l.due_date).slice(0, 10)} • Renewals: {l.renewal_count}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                  <Badge label={l.status} tone={statusTone(l.status)} />
                  {l.status === 'ISSUED' && (
                    <>
                      <Button title="Renew" size="sm" variant="outline" onPress={() => handleRenewLoan(l.id)} />
                      <Button
                        title="Return"
                        size="sm"
                        onPress={() => {
                          setReturnForm({ loanId: l.id, accessionOrBarcode: l.accession_number, returnCondition: 'GOOD', remarks: '' });
                          setReturnModalOpen(true);
                        }}
                      />
                    </>
                  )}
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      {/* MEMBERS & POLICIES TAB */}
      {activeTab === 'members' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Library Members</Text>
              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                <Button title="Sync Students" size="sm" variant="secondary" icon={<RefreshCw size={14} color={theme.text} />} onPress={handleAutoSyncStudents} />
                <Button title="Add Member" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setMemberModalOpen(true)} />
              </View>
            </View>
            {members.length === 0 ? (
              <EmptyState title="No library members" description="Click Sync Students or Add Member to register library borrowers." />
            ) : (
              members.map((m) => (
                <View key={m.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {m.full_name} ({m.member_number})
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {m.member_type} • Active Loans: {m.active_loans_count} • Fines: {formatINR(m.outstanding_fines)}
                    </Text>
                  </View>
                  <Badge label={m.status} tone={statusTone(m.status)} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Borrowing Policies</Text>
              <Button title="Configure Policy" size="sm" icon={<Settings size={14} color="#fff" />} onPress={() => setPolicyModalOpen(true)} />
            </View>
            {Object.entries(policiesQuery.data?.policies || {}).map(([type, pol]: [string, any]) => (
              <View key={type} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{type}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Max {pol.maxBooks} books • {pol.issueDays} days • {pol.maxRenewals} renewals • Grace {pol.graceDays}d • Fine {formatINR(pol.finePerDay)}/day (Cap {formatINR(pol.maxFineCap)})
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}

      {/* RESERVATIONS & FINES TAB */}
      {activeTab === 'fines' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Book Reservations & Waiting List</Text>
              <Button title="Reserve Book" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setReservationModalOpen(true)} />
            </View>
            {reservations.length === 0 ? (
              <EmptyState title="No reservations" description="Members can reserve titles that are currently out on loan." />
            ) : (
              reservations.map((r) => (
                <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{r.book_title} (Queue #{r.queue_position})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{r.member_name} ({r.member_number})</Text>
                  </View>
                  <Badge label={r.status} tone={statusTone(r.status)} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Overdue & Damage Fines</Text>
            {fines.length === 0 ? (
              <EmptyState title="No library fines" description="Overdue return fines and lost/damaged charges appear here." />
            ) : (
              fines.map((f) => (
                <View key={f.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {f.member_name} • {f.fine_type} ({formatINR(f.amount)})
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {f.book_title || 'Library Fine'} • {f.overdue_days} overdue day(s)
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                    <Badge label={f.status} tone={statusTone(f.status)} />
                    {f.status === 'PENDING' && (
                      <>
                        <Button title="Pay Cash" size="sm" onPress={() => handlePayFine(f.id)} />
                        <Button title="Waive" size="sm" variant="outline" onPress={() => setWaiveFineTarget(f)} />
                      </>
                    )}
                  </View>
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* DIGITAL LIBRARY TAB */}
      {activeTab === 'digital' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Digital Library Resources</Text>
            <Button title="Add Resource" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setDigitalModalOpen(true)} />
          </View>
          {digitalResources.length === 0 ? (
            <EmptyState title="No digital resources" description="Add authorized PDF books, e-books, audio resources, or learning links." />
          ) : (
            digitalResources.map((dr) => (
              <View key={dr.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{dr.title}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {dr.resource_type} • {dr.access_scope} • Views: {dr.access_count}
                  </Text>
                </View>
                <Button
                  title="Open"
                  size="sm"
                  variant="outline"
                  onPress={async () => {
                    try {
                      const res = await apiRequest<any>(`/school/library/digital-resources/${dr.id}/access`, { method: 'POST', token, body: {} });
                      if (Platform.OS === 'web' && typeof window !== 'undefined' && res.resourceUrl) {
                        window.open(res.resourceUrl, '_blank', 'noopener,noreferrer');
                      }
                      invalidateLibrary();
                    } catch (err: any) {
                      toast.show({ type: 'error', title: 'Access Denied', message: err?.message || 'Cannot access resource.' });
                    }
                  }}
                />
              </View>
            ))
          )}
        </Card>
      )}

      {/* AUDITS & REPORTS TAB */}
      {activeTab === 'operations' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Stock Verification & Audits</Text>
              <Button title="Start Audit" size="sm" icon={<ClipboardCheck size={14} color="#fff" />} onPress={() => setAuditModalOpen(true)} />
            </View>
            {audits.length === 0 ? (
              <EmptyState title="No stock audits" description="Start a physical stock verification session to reconcile shelf inventory." />
            ) : (
              audits.map((a) => (
                <View key={a.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{a.audit_number} • {a.title}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      Expected: {a.expected_count} • Verified: {a.verified_count} • Missing: {a.missing_count}
                    </Text>
                  </View>
                  <Badge label={a.status} tone={statusTone(a.status)} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Library Reports & CSV Exports</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
              <Button
                title="Export Book Catalog CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'library-catalog.csv',
                    ['Title', 'ISBN-13', 'Author', 'Category', 'Total Copies', 'Available'],
                    books.map((b) => [b.title, b.isbn13 || '', b.author_name || '', b.category_name || '', b.total_copies, b.available_copies]),
                  )
                }
              />
              <Button
                title="Export Loans CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'library-loans.csv',
                    ['Issue #', 'Book', 'Accession #', 'Member', 'Issue Date', 'Due Date', 'Status'],
                    loans.map((l) => [l.issue_number, l.book_title, l.accession_number, l.member_name, String(l.issue_date).slice(0, 10), String(l.due_date).slice(0, 10), l.status]),
                  )
                }
              />
              <Button
                title="Export Fines CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'library-fines.csv',
                    ['Member', 'Type', 'Overdue Days', 'Amount', 'Status'],
                    fines.map((f) => [f.member_name, f.fine_type, f.overdue_days, f.amount, f.status]),
                  )
                }
              />
            </View>
          </Card>
        </View>
      )}

      {/* MODAL: ADD BOOK */}
      <ModalDialog visible={bookModalOpen} title="Add Book to Catalog" onClose={() => setBookModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Book Title" value={bookForm.title} onChangeText={(v) => setBookForm((p) => ({ ...p, title: v }))} />
          <Input label="ISBN-13 (Optional)" value={bookForm.isbn13} onChangeText={(v) => setBookForm((p) => ({ ...p, isbn13: v }))} />
          <Input label="Author Name" value={bookForm.authorName} onChangeText={(v) => setBookForm((p) => ({ ...p, authorName: v }))} />
          <Input label="Category (e.g. Science, Fiction)" value={bookForm.categoryName} onChangeText={(v) => setBookForm((p) => ({ ...p, categoryName: v }))} />
          <Input label="Shelf / Rack Location" value={bookForm.shelfLocation} onChangeText={(v) => setBookForm((p) => ({ ...p, shelfLocation: v }))} />
          <Input label="Initial Physical Copies" keyboardType="numeric" value={bookForm.initialCopies} onChangeText={(v) => setBookForm((p) => ({ ...p, initialCopies: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setBookModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Add Book'} onPress={handleAddBook} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: BULK COPIES */}
      <ModalDialog visible={bulkCopiesModalOpen} title="Generate Bulk Physical Copies" onClose={() => setBulkCopiesModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Book Title</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {books.map((b) => (
              <Pressable key={b.id} onPress={() => setBulkCopyForm((p) => ({ ...p, bookId: b.id }))} style={[styles.chip, { borderColor: bulkCopyForm.bookId === b.id ? theme.primary : theme.border, backgroundColor: bulkCopyForm.bookId === b.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{b.title}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Quantity" keyboardType="numeric" value={bulkCopyForm.quantity} onChangeText={(v) => setBulkCopyForm((p) => ({ ...p, quantity: v }))} />
          <Input label="Shelf Location (Optional)" value={bulkCopyForm.shelfLocation} onChangeText={(v) => setBulkCopyForm((p) => ({ ...p, shelfLocation: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setBulkCopiesModalOpen(false)} />
            <Button title={submitting ? 'Generating...' : 'Generate Copies'} onPress={handleBulkCopies} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: ISSUE BOOK */}
      <ModalDialog visible={issueModalOpen} title="Issue Book to Member" onClose={() => setIssueModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Member</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {members.map((m) => (
              <Pressable key={m.id} onPress={() => setIssueForm((p) => ({ ...p, memberId: m.id }))} style={[styles.chip, { borderColor: issueForm.memberId === m.id ? theme.primary : theme.border, backgroundColor: issueForm.memberId === m.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{m.full_name} ({m.member_number})</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Available Physical Copy</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {availableCopies.map((c) => (
              <Pressable key={c.id} onPress={() => setIssueForm((p) => ({ ...p, copyId: c.id }))} style={[styles.chip, { borderColor: issueForm.copyId === c.id ? theme.primary : theme.border, backgroundColor: issueForm.copyId === c.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{c.accession_number} — {c.book_title}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Remarks (Optional)" value={issueForm.remarks} onChangeText={(v) => setIssueForm((p) => ({ ...p, remarks: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setIssueModalOpen(false)} />
            <Button title={submitting ? 'Issuing...' : 'Confirm Issue'} onPress={handleIssueBook} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: RETURN BOOK */}
      <ModalDialog visible={returnModalOpen} title="Return Book" onClose={() => setReturnModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Accession # or Barcode" value={returnForm.accessionOrBarcode} onChangeText={(v) => setReturnForm((p) => ({ ...p, accessionOrBarcode: v }))} />
          <Text style={styles.selectLabel(theme.text)}>Return Condition</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['GOOD', 'MINOR_WEAR', 'DAMAGED', 'LOST', 'REQUIRES_INSPECTION'].map((cond) => (
              <Pressable key={cond} onPress={() => setReturnForm((p) => ({ ...p, returnCondition: cond }))} style={[styles.chip, { borderColor: returnForm.returnCondition === cond ? theme.primary : theme.border, backgroundColor: returnForm.returnCondition === cond ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{cond}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setReturnModalOpen(false)} />
            <Button title={submitting ? 'Processing...' : 'Confirm Return'} onPress={handleReturnBook} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: ADD MEMBER */}
      <ModalDialog visible={memberModalOpen} title="Register Library Member" onClose={() => setMemberModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Member Type</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['STUDENT', 'TEACHER', 'STAFF', 'OTHER'].map((mt) => (
              <Pressable key={mt} onPress={() => setMemberForm((p) => ({ ...p, memberType: mt }))} style={[styles.chip, { borderColor: memberForm.memberType === mt ? theme.primary : theme.border, backgroundColor: memberForm.memberType === mt ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{mt}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Full Name" value={memberForm.fullName} onChangeText={(v) => setMemberForm((p) => ({ ...p, fullName: v }))} />
          <Input label="Class / Department (Optional)" value={memberForm.classSectionLabel} onChangeText={(v) => setMemberForm((p) => ({ ...p, classSectionLabel: v }))} />
          <Input label="Phone (Optional)" value={memberForm.contactPhone} onChangeText={(v) => setMemberForm((p) => ({ ...p, contactPhone: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setMemberModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Register Member'} onPress={handleAddMember} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: POLICY */}
      <ModalDialog visible={policyModalOpen} title="Configure Borrowing Policy" onClose={() => setPolicyModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['STUDENT', 'TEACHER', 'STAFF'].map((mt) => (
              <Pressable key={mt} onPress={() => setPolicyForm((p) => ({ ...p, memberType: mt }))} style={[styles.chip, { borderColor: policyForm.memberType === mt ? theme.primary : theme.border, backgroundColor: policyForm.memberType === mt ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{mt}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Max Books" keyboardType="numeric" value={policyForm.maxBooks} onChangeText={(v) => setPolicyForm((p) => ({ ...p, maxBooks: v }))} />
          <Input label="Issue Duration (Days)" keyboardType="numeric" value={policyForm.issueDays} onChangeText={(v) => setPolicyForm((p) => ({ ...p, issueDays: v }))} />
          <Input label="Max Renewals" keyboardType="numeric" value={policyForm.maxRenewals} onChangeText={(v) => setPolicyForm((p) => ({ ...p, maxRenewals: v }))} />
          <Input label="Grace Period (Days)" keyboardType="numeric" value={policyForm.graceDays} onChangeText={(v) => setPolicyForm((p) => ({ ...p, graceDays: v }))} />
          <Input label="Fine Per Day (INR)" keyboardType="numeric" value={policyForm.finePerDay} onChangeText={(v) => setPolicyForm((p) => ({ ...p, finePerDay: v }))} />
          <Input label="Max Fine Cap (INR)" keyboardType="numeric" value={policyForm.maxFineCap} onChangeText={(v) => setPolicyForm((p) => ({ ...p, maxFineCap: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setPolicyModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Policy'} onPress={handleSavePolicy} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: RESERVATION */}
      <ModalDialog visible={reservationModalOpen} title="Reserve Book Title" onClose={() => setReservationModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Book</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {books.map((b) => (
              <Pressable key={b.id} onPress={() => setReservationForm((p) => ({ ...p, bookId: b.id }))} style={[styles.chip, { borderColor: reservationForm.bookId === b.id ? theme.primary : theme.border, backgroundColor: reservationForm.bookId === b.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{b.title}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Member</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {members.map((m) => (
              <Pressable key={m.id} onPress={() => setReservationForm((p) => ({ ...p, memberId: m.id }))} style={[styles.chip, { borderColor: reservationForm.memberId === m.id ? theme.primary : theme.border, backgroundColor: reservationForm.memberId === m.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{m.full_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setReservationModalOpen(false)} />
            <Button title={submitting ? 'Reserving...' : 'Place Reservation'} onPress={handleCreateReservation} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: WAIVE FINE */}
      <ModalDialog visible={!!waiveFineTarget} title="Waive Library Fine" onClose={() => setWaiveFineTarget(null)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Mandatory Waiver Reason" value={waiveReason} onChangeText={setWaiveReason} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setWaiveFineTarget(null)} />
            <Button title={submitting ? 'Waiving...' : 'Approve Waiver'} onPress={handleWaiveFine} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: BARCODE & QR LABEL */}
      <ModalDialog visible={!!barcodeCopy} title="Library Barcode & QR Label" onClose={() => setBarcodeCopy(null)}>
        {barcodeCopy && (
          <View style={{ gap: SPACING.md }}>
            <View style={{ padding: SPACING.lg, borderRadius: RADIUS.md, borderWidth: 1, borderColor: theme.border, alignItems: 'center', gap: 8 }}>
              <QrCode size={64} color={theme.text} />
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 16, color: theme.text }}>{barcodeCopy.accession_number}</Text>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>{barcodeCopy.book_title}</Text>
              <Text style={{ fontSize: 12, color: theme.primary }}>{barcodeCopy.barcode}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button title="Close" onPress={() => setBarcodeCopy(null)} />
            </View>
          </View>
        )}
      </ModalDialog>

      {/* MODAL: START AUDIT */}
      <ModalDialog visible={auditModalOpen} title="Start Stock Verification Audit" onClose={() => setAuditModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Audit Title" placeholder="e.g., Annual Stock Check 2026" value={auditForm.title} onChangeText={(v) => setAuditForm((p) => ({ ...p, title: v }))} />
          <Input label="Notes (Optional)" value={auditForm.notes} onChangeText={(v) => setAuditForm((p) => ({ ...p, notes: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setAuditModalOpen(false)} />
            <Button title={submitting ? 'Starting...' : 'Start Audit'} onPress={handleStartAudit} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: DIGITAL RESOURCE */}
      <ModalDialog visible={digitalModalOpen} title="Add Digital Library Resource" onClose={() => setDigitalModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Title" value={digitalForm.title} onChangeText={(v) => setDigitalForm((p) => ({ ...p, title: v }))} />
          <Input label="Author (Optional)" value={digitalForm.authorName} onChangeText={(v) => setDigitalForm((p) => ({ ...p, authorName: v }))} />
          <Input label="Resource URL (PDF / E-Book / Link)" value={digitalForm.resourceUrl} onChangeText={(v) => setDigitalForm((p) => ({ ...p, resourceUrl: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setDigitalModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Resource'} onPress={handleAddDigital} disabled={submitting} />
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

import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Download,
  FileText,
  Fuel,
  MapPin,
  Navigation,
  Plus,
  Route,
  ShieldCheck,
  Users,
  Wrench,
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

type TransportTab = 'overview' | 'vehicles' | 'routes' | 'allocations' | 'trips' | 'operations';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'VERIFIED':
    case 'COMPLETED':
    case 'BOARDED':
    case 'DROPPED':
    case 'RESOLVED':
      return 'success';
    case 'SCHEDULED':
    case 'READY':
    case 'IN_PROGRESS':
    case 'PENDING':
    case 'UNDER_MAINTENANCE':
    case 'OPEN':
      return 'warning';
    case 'INACTIVE':
    case 'OUT_OF_SERVICE':
    case 'REJECTED':
    case 'CANCELLED':
    case 'ABSENT':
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

export function TransportScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<TransportTab>('overview');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [attendanceTripId, setAttendanceTripId] = useState<string | null>(null);
  const [docVehicleId, setDocVehicleId] = useState<string | null>(null);

  // Modals
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [docModalOpen, setDocModalOpen] = useState(false);

  // Forms
  const [vehicleForm, setVehicleForm] = useState({
    vehicleName: '',
    registrationNumber: '',
    vehicleType: 'SCHOOL_BUS',
    seatingCapacity: '40',
    permittedCapacity: '40',
    fuelType: 'DIESEL',
    gpsDeviceId: '',
  });
  const [staffForm, setStaffForm] = useState({
    roleType: 'DRIVER',
    fullName: '',
    phone: '',
    licenseNumber: '',
    licenseExpiryDate: '2028-12-31',
  });
  const [routeForm, setRouteForm] = useState({
    routeName: '',
    routeCode: '',
    startingPoint: '',
    destination: '',
    vehicleId: '',
    driverId: '',
    estimatedDistanceKm: '',
  });
  const [stopForm, setStopForm] = useState({
    stopName: '',
    stopSequence: '1',
    landmark: '',
    pickupTime: '07:30',
    dropTime: '14:30',
    monthlyFee: '1200',
  });
  const [allocForm, setAllocForm] = useState({
    studentId: '',
    routeId: '',
    pickupStopId: '',
    monthlyCharge: '1200',
    authorizedPickupContact: '',
  });
  const [tripForm, setTripForm] = useState({
    routeId: '',
    vehicleId: '',
    driverId: '',
    tripType: 'MORNING_PICKUP',
    scheduledStartTime: '07:15',
  });
  const [docForm, setDocForm] = useState({
    documentType: 'INSURANCE',
    documentNumber: '',
    expiryDate: '2027-12-31',
  });
  const [maintForm, setMaintForm] = useState({
    vehicleId: '',
    maintenanceType: 'ROUTINE_SERVICING',
    cost: '',
    description: '',
    nextServiceDate: '',
  });
  const [fuelForm, setFuelForm] = useState({
    vehicleId: '',
    quantity: '',
    pricePerUnit: '',
    odometerReading: '',
    fuelStation: '',
  });
  const [incidentForm, setIncidentForm] = useState({
    vehicleId: '',
    category: 'OTHER',
    locationLabel: '',
    description: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({
    queryKey: ['transport', 'dashboard'],
    queryFn: () => apiRequest<any>('/school/transport/dashboard', { token }),
    enabled: !!token,
  });
  const vehiclesQuery = useQuery({
    queryKey: ['transport', 'vehicles'],
    queryFn: () => apiRequest<any>('/school/transport/vehicles', { token }),
    enabled: !!token,
  });
  const staffQuery = useQuery({
    queryKey: ['transport', 'staff'],
    queryFn: () => apiRequest<any>('/school/transport/staff', { token }),
    enabled: !!token,
  });
  const routesQuery = useQuery({
    queryKey: ['transport', 'routes'],
    queryFn: () => apiRequest<any>('/school/transport/routes', { token }),
    enabled: !!token,
  });
  const stopsQuery = useQuery({
    queryKey: ['transport', 'stops', selectedRouteId],
    queryFn: () => apiRequest<any>(`/school/transport/routes/${selectedRouteId}/stops`, { token }),
    enabled: !!token && !!selectedRouteId,
  });
  const allocationsQuery = useQuery({
    queryKey: ['transport', 'allocations'],
    queryFn: () => apiRequest<any>('/school/transport/allocations', { token }),
    enabled: !!token,
  });
  const tripsQuery = useQuery({
    queryKey: ['transport', 'trips'],
    queryFn: () => apiRequest<any>('/school/transport/trips', { token }),
    enabled: !!token,
  });
  const tripAttendanceQuery = useQuery({
    queryKey: ['transport', 'attendance', attendanceTripId],
    queryFn: () => apiRequest<any>(`/school/transport/trips/${attendanceTripId}/attendance`, { token }),
    enabled: !!token && !!attendanceTripId,
  });
  const vehicleDocsQuery = useQuery({
    queryKey: ['transport', 'docs', docVehicleId],
    queryFn: () => apiRequest<any>(`/school/transport/vehicles/${docVehicleId}/documents`, { token }),
    enabled: !!token && !!docVehicleId,
  });
  const gpsQuery = useQuery({
    queryKey: ['transport', 'gps'],
    queryFn: () => apiRequest<any>('/school/transport/gps/locations', { token }),
    enabled: !!token,
  });
  const maintQuery = useQuery({
    queryKey: ['transport', 'maintenance'],
    queryFn: () => apiRequest<any>('/school/transport/maintenance', { token }),
    enabled: !!token,
  });
  const fuelQuery = useQuery({
    queryKey: ['transport', 'fuel'],
    queryFn: () => apiRequest<any>('/school/transport/fuel', { token }),
    enabled: !!token,
  });
  const incidentsQuery = useQuery({
    queryKey: ['transport', 'incidents'],
    queryFn: () => apiRequest<any>('/school/transport/incidents', { token }),
    enabled: !!token,
  });
  const studentsQuery = useQuery({
    queryKey: ['transport', 'students'],
    queryFn: () => apiRequest<any>('/school/students?limit=200', { token }),
    enabled: !!token,
  });

  const invalidateTransport = () => qc.invalidateQueries({ queryKey: ['transport'] });

  const stats = dashboardQuery.data?.stats || {};
  const routeDistribution: any[] = dashboardQuery.data?.routeDistribution || [];
  const todaysTrips: any[] = dashboardQuery.data?.todaysTrips || [];
  const expiringDocuments: any[] = dashboardQuery.data?.expiringDocuments || [];
  const vehicles: any[] = vehiclesQuery.data?.vehicles || [];
  const staff: any[] = staffQuery.data?.staff || [];
  const drivers = useMemo(() => staff.filter((s) => s.role_type === 'DRIVER'), [staff]);
  const routes: any[] = routesQuery.data?.routes || [];
  const stops: any[] = stopsQuery.data?.stops || [];
  const allocations: any[] = allocationsQuery.data?.allocations || [];
  const trips: any[] = tripsQuery.data?.trips || [];
  const tripAttendance: any[] = tripAttendanceQuery.data?.attendance || [];
  const vehicleDocs: any[] = vehicleDocsQuery.data?.documents || [];
  const gpsLocations: any[] = gpsQuery.data?.locations || [];
  const maintLogs: any[] = maintQuery.data?.logs || [];
  const fuelLogs: any[] = fuelQuery.data?.logs || [];
  const incidents: any[] = incidentsQuery.data?.incidents || [];
  const students: any[] = studentsQuery.data?.students || studentsQuery.data?.data || [];

  const handleAddVehicle = async () => {
    if (!vehicleForm.vehicleName.trim() || !vehicleForm.registrationNumber.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Vehicle name and registration number are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/vehicles', { method: 'POST', token, body: vehicleForm });
      toast.show({ type: 'success', title: 'Vehicle Added' });
      setVehicleModalOpen(false);
      setVehicleForm({ vehicleName: '', registrationNumber: '', vehicleType: 'SCHOOL_BUS', seatingCapacity: '40', permittedCapacity: '40', fuelType: 'DIESEL', gpsDeviceId: '' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add vehicle.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddStaff = async () => {
    if (!staffForm.fullName.trim()) {
      toast.show({ type: 'error', title: 'Name required', message: 'Enter driver/conductor full name.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/staff', { method: 'POST', token, body: { ...staffForm, verificationStatus: 'VERIFIED' } });
      toast.show({ type: 'success', title: 'Transport Staff Registered' });
      setStaffModalOpen(false);
      setStaffForm({ roleType: 'DRIVER', fullName: '', phone: '', licenseNumber: '', licenseExpiryDate: '2028-12-31' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add staff.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddRoute = async () => {
    if (!routeForm.routeName.trim() || !routeForm.routeCode.trim() || !routeForm.startingPoint.trim() || !routeForm.destination.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Route name, code, origin and destination are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/routes', {
        method: 'POST',
        token,
        body: {
          ...routeForm,
          estimatedDistanceKm: routeForm.estimatedDistanceKm ? Number(routeForm.estimatedDistanceKm) : undefined,
        },
      });
      toast.show({ type: 'success', title: 'Route Created' });
      setRouteModalOpen(false);
      setRouteForm({ routeName: '', routeCode: '', startingPoint: '', destination: '', vehicleId: '', driverId: '', estimatedDistanceKm: '' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create route.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddStop = async () => {
    if (!selectedRouteId || !stopForm.stopName.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Select a route and enter stop name.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/school/transport/routes/${selectedRouteId}/stops`, { method: 'POST', token, body: stopForm });
      toast.show({ type: 'success', title: 'Stop Added' });
      setStopModalOpen(false);
      setStopForm({ stopName: '', stopSequence: String(stops.length + 2), landmark: '', pickupTime: '07:30', dropTime: '14:30', monthlyFee: '1200' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add stop.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocateStudent = async () => {
    if (!allocForm.studentId || !allocForm.routeId) {
      toast.show({ type: 'error', title: 'Missing selection', message: 'Select both student and route.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/allocations', { method: 'POST', token, body: allocForm });
      toast.show({ type: 'success', title: 'Student Allocated to Route' });
      setAllocModalOpen(false);
      setAllocForm({ studentId: '', routeId: '', pickupStopId: '', monthlyCharge: '1200', authorizedPickupContact: '' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Allocation Blocked', message: err?.message || 'Could not allocate student.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTrip = async () => {
    if (!tripForm.routeId || !tripForm.vehicleId) {
      toast.show({ type: 'error', title: 'Missing selection', message: 'Select route and vehicle.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/trips', { method: 'POST', token, body: tripForm });
      toast.show({ type: 'success', title: 'Trip Scheduled' });
      setTripModalOpen(false);
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Compliance / Validation Block', message: err?.message || 'Could not schedule trip.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTripAction = async (tripId: string, action: 'start' | 'complete') => {
    try {
      await apiRequest(`/school/transport/trips/${tripId}/${action}`, { method: 'POST', token, body: {} });
      toast.show({ type: 'success', title: action === 'start' ? 'Trip Started' : 'Trip Completed' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not update trip.' });
    }
  };

  const handleMarkAttendance = async (studentId: string, status: 'BOARDED' | 'DROPPED' | 'ABSENT') => {
    if (!attendanceTripId) return;
    try {
      await apiRequest(`/school/transport/trips/${attendanceTripId}/attendance`, {
        method: 'POST',
        token,
        body: { studentId, status },
      });
      toast.show({ type: 'success', title: `Marked ${status}` });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Blocked', message: err?.message || 'Cannot update boarding status.' });
    }
  };

  const handleAddDocument = async () => {
    if (!docVehicleId || !docForm.documentNumber.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest(`/school/transport/vehicles/${docVehicleId}/documents`, { method: 'POST', token, body: docForm });
      toast.show({ type: 'success', title: 'Document Uploaded (Pending Verification)' });
      setDocModalOpen(false);
      setDocForm({ documentType: 'INSURANCE', documentNumber: '', expiryDate: '2027-12-31' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not save document.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyDoc = async (docId: string) => {
    try {
      await apiRequest(`/school/transport/documents/${docId}/verify`, { method: 'PATCH', token, body: { status: 'VERIFIED' } });
      toast.show({ type: 'success', title: 'Document Verified' });
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Verification failed.' });
    }
  };

  const handleAddMaint = async () => {
    if (!maintForm.vehicleId) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/maintenance', { method: 'POST', token, body: maintForm });
      toast.show({ type: 'success', title: 'Maintenance Logged' });
      setMaintModalOpen(false);
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not log maintenance.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddFuel = async () => {
    if (!fuelForm.vehicleId || !fuelForm.quantity || !fuelForm.pricePerUnit) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/fuel', { method: 'POST', token, body: fuelForm });
      toast.show({ type: 'success', title: 'Fuel Entry Logged' });
      setFuelModalOpen(false);
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not log fuel.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddIncident = async () => {
    if (!incidentForm.description.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/transport/incidents', { method: 'POST', token, body: incidentForm });
      toast.show({ type: 'success', title: 'Incident Reported' });
      setIncidentModalOpen(false);
      invalidateTransport();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not report incident.' });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: TransportTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'vehicles', label: 'Vehicles & Docs' },
    { key: 'routes', label: 'Routes & Stops' },
    { key: 'allocations', label: 'Staff & Allocations' },
    { key: 'trips', label: 'Trips & Attendance' },
    { key: 'operations', label: 'GPS, Maintenance & Reports' },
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
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Transport Management</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Manage school buses, compliance documents, drivers, routes & stops, student allocations, daily trips, boarding attendance, and GPS tracking.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Add Vehicle" icon={<Plus size={16} color="#fff" />} onPress={() => setVehicleModalOpen(true)} />
          <Button title="Create Route" variant="secondary" icon={<Route size={16} color={theme.text} />} onPress={() => setRouteModalOpen(true)} />
          <Button title="Schedule Trip" variant="outline" icon={<Bus size={16} color={theme.primary} />} onPress={() => setTripModalOpen(true)} />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4].map((i) => (
            <View key={i} style={{ width: cardWidth }}>
              <Skeleton height={92} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Total Vehicles" value={String(stats.totalVehicles ?? 0)} icon={<Bus size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Vehicles" value={String(stats.activeVehicles ?? 0)} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Under Maintenance" value={String(stats.underMaintenance ?? 0)} icon={<Wrench size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Routes" value={`${stats.activeRoutes ?? 0}/${stats.totalRoutes ?? 0}`} icon={<Route size={18} color={theme.primary} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Transport Students" value={String(stats.totalTransportStudents ?? 0)} icon={<Users size={18} color={theme.primary} />} tone="purple" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Drivers / Conductors" value={`${stats.drivers ?? 0} / ${stats.conductors ?? 0}`} icon={<ShieldCheck size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Today's Trips" value={String(stats.todaysTrips ?? 0)} icon={<Navigation size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending / Expired Docs" value={String(stats.pendingDocuments ?? 0)} icon={<AlertTriangle size={18} color={theme.danger} />} tone="danger" /></View>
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
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Route-wise Student Distribution</Text>
            {routeDistribution.length === 0 ? (
              <EmptyState title="No routes configured" description="Create transport routes and allocate students." />
            ) : (
              routeDistribution.map((r) => (
                <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{r.route_name} ({r.route_code})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{r.registration_number || 'Unassigned Vehicle'}</Text>
                  </View>
                  <Badge label={`${r.student_count}${r.permitted_capacity ? `/${r.permitted_capacity}` : ''} Students`} tone="primary" />
                </View>
              ))
            )}
          </Card>

          <Card style={{ flex: 1.3, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Today's Trips & Document Alerts</Text>
            {expiringDocuments.length > 0 && (
              <View style={{ gap: SPACING.xs }}>
                <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color: theme.danger }}>EXPIRING / PENDING DOCUMENTS</Text>
                {expiringDocuments.map((d) => (
                  <View key={d.id} style={[styles.listRow, { borderColor: theme.warning }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>{d.registration_number} • {d.document_type} (Exp: {String(d.expiry_date).slice(0, 10)})</Text>
                    <Badge label={d.verification_status} tone={statusTone(d.verification_status)} />
                  </View>
                ))}
              </View>
            )}
            {todaysTrips.length === 0 ? (
              <EmptyState title="No trips scheduled today" description="Click Schedule Trip to create today's morning pickup or afternoon drop." />
            ) : (
              todaysTrips.map((t) => (
                <View key={t.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{t.trip_number} • {t.route_name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{t.registration_number} • {t.driver_name || 'No Driver'} • {t.trip_type}</Text>
                  </View>
                  <Badge label={t.status} tone={statusTone(t.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* VEHICLES & DOCS TAB */}
      {activeTab === 'vehicles' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Vehicle Directory</Text>
              <Button title="Add Vehicle" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setVehicleModalOpen(true)} />
            </View>
            {vehicles.length === 0 ? (
              <EmptyState title="No vehicles registered" description="Add school buses or vans to begin transport operations." />
            ) : (
              vehicles.map((v) => (
                <View key={v.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{v.vehicle_name} ({v.registration_number})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {v.vehicle_type} • Capacity {v.seating_capacity}/{v.permitted_capacity} • {v.fuel_type}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                    <Badge label={v.status} tone={statusTone(v.status)} />
                    <Button title="Docs" size="sm" variant="outline" onPress={() => setDocVehicleId(v.id)} />
                  </View>
                </View>
              ))
            )}
          </Card>

          {docVehicleId && (
            <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
              <View style={styles.sectionHeader}>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Vehicle Compliance Documents</Text>
                <Button title="Upload Document" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setDocModalOpen(true)} />
              </View>
              {vehicleDocs.length === 0 ? (
                <EmptyState title="No documents uploaded" description="Upload RC, Insurance, Fitness, and PUC certificates." />
              ) : (
                vehicleDocs.map((d) => (
                  <View key={d.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{d.document_type} • #{d.document_number}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>Expires: {String(d.expiry_date).slice(0, 10)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                      <Badge label={d.verification_status} tone={statusTone(d.verification_status)} />
                      {d.verification_status === 'PENDING' && (
                        <Button title="Verify" size="sm" onPress={() => handleVerifyDoc(d.id)} />
                      )}
                    </View>
                  </View>
                ))
              )}
            </Card>
          )}
        </View>
      )}

      {/* ROUTES & STOPS TAB */}
      {activeTab === 'routes' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Transport Routes</Text>
              <Button title="Create Route" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setRouteModalOpen(true)} />
            </View>
            {routes.length === 0 ? (
              <EmptyState title="No routes configured" description="Create a route and assign a vehicle and stops." />
            ) : (
              routes.map((r) => (
                <View key={r.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{r.route_name} ({r.route_code})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {r.starting_point} → {r.destination} • Bus: {r.registration_number || 'Unassigned'} • Students: {r.allocated_students}
                    </Text>
                  </View>
                  <Button title="Manage Stops" size="sm" variant="outline" onPress={() => setSelectedRouteId(r.id)} />
                </View>
              ))
            )}
          </Card>

          {selectedRouteId && (
            <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
              <View style={styles.sectionHeader}>
                <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Route Stop Sequence</Text>
                <Button title="Add Stop" size="sm" icon={<MapPin size={14} color="#fff" />} onPress={() => setStopModalOpen(true)} />
              </View>
              {stops.length === 0 ? (
                <EmptyState title="No stops added" description="Add ordered pickup/drop stops along this route." />
              ) : (
                stops.map((s) => (
                  <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>#{s.stop_sequence} {s.stop_name}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        Pickup: {s.pickup_time || '—'} • Drop: {s.drop_time || '—'} • Fee: {formatINR(s.monthly_fee)}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </Card>
          )}
        </View>
      )}

      {/* STAFF & ALLOCATIONS TAB */}
      {activeTab === 'allocations' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Drivers & Conductors</Text>
              <Button title="Add Staff" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setStaffModalOpen(true)} />
            </View>
            {staff.length === 0 ? (
              <EmptyState title="No transport staff" description="Register drivers and conductors with license details." />
            ) : (
              staff.map((st) => (
                <View key={st.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{st.full_name} ({st.role_type})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {st.license_number ? `DL: ${st.license_number} (Exp: ${String(st.license_expiry_date || '').slice(0, 10)})` : 'Conductor'}
                    </Text>
                  </View>
                  <Badge label={st.verification_status} tone={statusTone(st.verification_status)} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Student Transport Allocations</Text>
              <Button title="Allocate Student" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setAllocModalOpen(true)} />
            </View>
            {allocations.length === 0 ? (
              <EmptyState title="No student allocations" description="Assign students to transport routes and stops." />
            ) : (
              allocations.map((a) => (
                <View key={a.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {a.first_name} {a.last_name} ({a.admission_number})
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {a.route_name} • Charge: {formatINR(a.monthly_charge)}/mo
                    </Text>
                  </View>
                  <Badge label={a.status} tone={statusTone(a.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* TRIPS & ATTENDANCE TAB */}
      {activeTab === 'trips' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Daily Trips</Text>
              <Button title="Schedule Trip" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setTripModalOpen(true)} />
            </View>
            {trips.length === 0 ? (
              <EmptyState title="No trips scheduled" description="Schedule a trip to start tracking boarding & drop-off attendance." />
            ) : (
              trips.map((t) => (
                <View key={t.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{t.trip_number} • {t.route_name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{String(t.trip_date).slice(0, 10)} • {t.registration_number} • {t.trip_type}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                    <Badge label={t.status} tone={statusTone(t.status)} />
                    {t.status === 'SCHEDULED' && <Button title="Start" size="sm" onPress={() => handleTripAction(t.id, 'start')} />}
                    {t.status === 'IN_PROGRESS' && <Button title="Complete" size="sm" onPress={() => handleTripAction(t.id, 'complete')} />}
                    <Button title="Boarding" size="sm" variant="outline" onPress={() => setAttendanceTripId(t.id)} />
                  </View>
                </View>
              ))
            )}
          </Card>

          {attendanceTripId && (
            <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Student Boarding & Drop Attendance</Text>
              {tripAttendance.length === 0 ? (
                <EmptyState title="No students on this trip" description="Allocate students to this route before scheduling trips." />
              ) : (
                tripAttendance.map((att) => (
                  <View key={att.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{att.first_name} {att.last_name}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>Stop: {att.stop_name || 'Main Route'}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                      <Badge label={att.status} tone={statusTone(att.status)} />
                      {att.status === 'SCHEDULED' && (
                        <>
                          <Button title="Board" size="sm" onPress={() => handleMarkAttendance(att.student_id, 'BOARDED')} />
                          <Button title="Absent" size="sm" variant="outline" onPress={() => handleMarkAttendance(att.student_id, 'ABSENT')} />
                        </>
                      )}
                      {att.status === 'BOARDED' && (
                        <Button title="Drop Off" size="sm" onPress={() => handleMarkAttendance(att.student_id, 'DROPPED')} />
                      )}
                    </View>
                  </View>
                ))
              )}
            </Card>
          )}
        </View>
      )}

      {/* GPS, MAINTENANCE, INCIDENTS & REPORTS TAB */}
      {activeTab === 'operations' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Live GPS Vehicle Locations</Text>
            {gpsLocations.length === 0 ? (
              <EmptyState title="GPS unavailable" description="No GPS hardware telemetry received yet. Vehicle coordinates appear here when a configured GPS provider or driver device reports." />
            ) : (
              gpsLocations.map((loc) => (
                <View key={loc.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{loc.vehicle_name} ({loc.registration_number})</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{loc.latitude}, {loc.longitude} • {loc.speed_kmh} km/h</Text>
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Maintenance & Fuel Logs</Text>
              <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                <Button title="Log Service" size="sm" variant="secondary" icon={<Wrench size={14} color={theme.text} />} onPress={() => setMaintModalOpen(true)} />
                <Button title="Log Fuel" size="sm" variant="secondary" icon={<Fuel size={14} color={theme.text} />} onPress={() => setFuelModalOpen(true)} />
                <Button title="Incident" size="sm" variant="danger" icon={<AlertTriangle size={14} color="#fff" />} onPress={() => setIncidentModalOpen(true)} />
              </View>
            </View>
            <Text style={{ fontSize: 12, color: theme.textMuted }}>
              Maintenance records: {maintLogs.length} • Fuel logs: {fuelLogs.length} • Incidents: {incidents.length}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
              <Button
                title="Export Vehicles CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'transport-vehicles.csv',
                    ['Name', 'Reg #', 'Type', 'Capacity', 'Status'],
                    vehicles.map((v) => [v.vehicle_name, v.registration_number, v.vehicle_type, v.permitted_capacity, v.status]),
                  )
                }
              />
              <Button
                title="Export Allocations CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'transport-allocations.csv',
                    ['Student', 'Admission #', 'Route', 'Monthly Charge', 'Status'],
                    allocations.map((a) => [`${a.first_name} ${a.last_name}`, a.admission_number || '', a.route_name, a.monthly_charge, a.status]),
                  )
                }
              />
            </View>
          </Card>
        </View>
      )}

      {/* MODALS */}
      <ModalDialog visible={vehicleModalOpen} title="Add School Vehicle" onClose={() => setVehicleModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Vehicle Name" placeholder="e.g., Bus 01" value={vehicleForm.vehicleName} onChangeText={(v) => setVehicleForm((p) => ({ ...p, vehicleName: v }))} />
          <Input label="Registration Number" placeholder="e.g., PB10AB1234" value={vehicleForm.registrationNumber} onChangeText={(v) => setVehicleForm((p) => ({ ...p, registrationNumber: v.toUpperCase() }))} />
          <Input label="Seating Capacity" keyboardType="numeric" value={vehicleForm.seatingCapacity} onChangeText={(v) => setVehicleForm((p) => ({ ...p, seatingCapacity: v }))} />
          <Input label="Permitted Capacity" keyboardType="numeric" value={vehicleForm.permittedCapacity} onChangeText={(v) => setVehicleForm((p) => ({ ...p, permittedCapacity: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setVehicleModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Vehicle'} onPress={handleAddVehicle} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={staffModalOpen} title="Add Driver / Conductor" onClose={() => setStaffModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['DRIVER', 'CONDUCTOR'].map((rt) => (
              <Pressable key={rt} onPress={() => setStaffForm((p) => ({ ...p, roleType: rt }))} style={[styles.chip, { borderColor: staffForm.roleType === rt ? theme.primary : theme.border, backgroundColor: staffForm.roleType === rt ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{rt}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Full Name" value={staffForm.fullName} onChangeText={(v) => setStaffForm((p) => ({ ...p, fullName: v }))} />
          <Input label="Phone" value={staffForm.phone} onChangeText={(v) => setStaffForm((p) => ({ ...p, phone: v }))} />
          {staffForm.roleType === 'DRIVER' && (
            <>
              <Input label="Driving License Number" value={staffForm.licenseNumber} onChangeText={(v) => setStaffForm((p) => ({ ...p, licenseNumber: v }))} />
              <Input label="License Expiry (YYYY-MM-DD)" value={staffForm.licenseExpiryDate} onChangeText={(v) => setStaffForm((p) => ({ ...p, licenseExpiryDate: v }))} />
            </>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setStaffModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Staff'} onPress={handleAddStaff} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={routeModalOpen} title="Create Transport Route" onClose={() => setRouteModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Route Name" placeholder="e.g., North Sector Route" value={routeForm.routeName} onChangeText={(v) => setRouteForm((p) => ({ ...p, routeName: v }))} />
          <Input label="Route Code" placeholder="e.g., RT-01" value={routeForm.routeCode} onChangeText={(v) => setRouteForm((p) => ({ ...p, routeCode: v.toUpperCase() }))} />
          <Input label="Starting Point" value={routeForm.startingPoint} onChangeText={(v) => setRouteForm((p) => ({ ...p, startingPoint: v }))} />
          <Input label="Destination" value={routeForm.destination} onChangeText={(v) => setRouteForm((p) => ({ ...p, destination: v }))} />
          <Text style={styles.selectLabel(theme.text)}>Assign Vehicle (Optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {vehicles.map((v) => (
              <Pressable key={v.id} onPress={() => setRouteForm((p) => ({ ...p, vehicleId: v.id }))} style={[styles.chip, { borderColor: routeForm.vehicleId === v.id ? theme.primary : theme.border, backgroundColor: routeForm.vehicleId === v.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{v.registration_number}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setRouteModalOpen(false)} />
            <Button title={submitting ? 'Creating...' : 'Create Route'} onPress={handleAddRoute} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={stopModalOpen} title="Add Route Stop" onClose={() => setStopModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Stop Name" value={stopForm.stopName} onChangeText={(v) => setStopForm((p) => ({ ...p, stopName: v }))} />
          <Input label="Sequence #" keyboardType="numeric" value={stopForm.stopSequence} onChangeText={(v) => setStopForm((p) => ({ ...p, stopSequence: v }))} />
          <Input label="Pickup Time" value={stopForm.pickupTime} onChangeText={(v) => setStopForm((p) => ({ ...p, pickupTime: v }))} />
          <Input label="Monthly Fee (INR)" keyboardType="numeric" value={stopForm.monthlyFee} onChangeText={(v) => setStopForm((p) => ({ ...p, monthlyFee: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setStopModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Add Stop'} onPress={handleAddStop} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={allocModalOpen} title="Allocate Student to Route" onClose={() => setAllocModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Student</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {students.slice(0, 40).map((st) => (
              <Pressable key={st.id} onPress={() => setAllocForm((p) => ({ ...p, studentId: st.id }))} style={[styles.chip, { borderColor: allocForm.studentId === st.id ? theme.primary : theme.border, backgroundColor: allocForm.studentId === st.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{st.first_name || st.firstName} {st.last_name || st.lastName}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Route</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {routes.map((r) => (
              <Pressable key={r.id} onPress={() => setAllocForm((p) => ({ ...p, routeId: r.id }))} style={[styles.chip, { borderColor: allocForm.routeId === r.id ? theme.primary : theme.border, backgroundColor: allocForm.routeId === r.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{r.route_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Monthly Transport Charge (INR)" keyboardType="numeric" value={allocForm.monthlyCharge} onChangeText={(v) => setAllocForm((p) => ({ ...p, monthlyCharge: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setAllocModalOpen(false)} />
            <Button title={submitting ? 'Allocating...' : 'Confirm Allocation'} onPress={handleAllocateStudent} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={tripModalOpen} title="Schedule Daily Trip" onClose={() => setTripModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Route</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {routes.map((r) => (
              <Pressable key={r.id} onPress={() => setTripForm((p) => ({ ...p, routeId: r.id, vehicleId: r.vehicle_id || p.vehicleId, driverId: r.driver_id || p.driverId }))} style={[styles.chip, { borderColor: tripForm.routeId === r.id ? theme.primary : theme.border, backgroundColor: tripForm.routeId === r.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{r.route_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Vehicle</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {vehicles.map((v) => (
              <Pressable key={v.id} onPress={() => setTripForm((p) => ({ ...p, vehicleId: v.id }))} style={[styles.chip, { borderColor: tripForm.vehicleId === v.id ? theme.primary : theme.border, backgroundColor: tripForm.vehicleId === v.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{v.registration_number}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Driver (Optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {drivers.map((d) => (
              <Pressable key={d.id} onPress={() => setTripForm((p) => ({ ...p, driverId: d.id }))} style={[styles.chip, { borderColor: tripForm.driverId === d.id ? theme.primary : theme.border, backgroundColor: tripForm.driverId === d.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{d.full_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setTripModalOpen(false)} />
            <Button title={submitting ? 'Scheduling...' : 'Schedule Trip'} onPress={handleCreateTrip} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={docModalOpen} title="Upload Vehicle Compliance Document" onClose={() => setDocModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['RC', 'INSURANCE', 'FITNESS', 'PUC', 'PERMIT'].map((dt) => (
              <Pressable key={dt} onPress={() => setDocForm((p) => ({ ...p, documentType: dt }))} style={[styles.chip, { borderColor: docForm.documentType === dt ? theme.primary : theme.border, backgroundColor: docForm.documentType === dt ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{dt}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Document Number" value={docForm.documentNumber} onChangeText={(v) => setDocForm((p) => ({ ...p, documentNumber: v }))} />
          <Input label="Expiry Date (YYYY-MM-DD)" value={docForm.expiryDate} onChangeText={(v) => setDocForm((p) => ({ ...p, expiryDate: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setDocModalOpen(false)} />
            <Button title={submitting ? 'Uploading...' : 'Save Document'} onPress={handleAddDocument} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={maintModalOpen} title="Log Vehicle Maintenance" onClose={() => setMaintModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {vehicles.map((v) => (
              <Pressable key={v.id} onPress={() => setMaintForm((p) => ({ ...p, vehicleId: v.id }))} style={[styles.chip, { borderColor: maintForm.vehicleId === v.id ? theme.primary : theme.border, backgroundColor: maintForm.vehicleId === v.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{v.registration_number}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Cost (INR)" keyboardType="numeric" value={maintForm.cost} onChangeText={(v) => setMaintForm((p) => ({ ...p, cost: v }))} />
          <Input label="Description" value={maintForm.description} onChangeText={(v) => setMaintForm((p) => ({ ...p, description: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setMaintModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Log Maintenance'} onPress={handleAddMaint} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={fuelModalOpen} title="Log Fuel Entry" onClose={() => setFuelModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {vehicles.map((v) => (
              <Pressable key={v.id} onPress={() => setFuelForm((p) => ({ ...p, vehicleId: v.id }))} style={[styles.chip, { borderColor: fuelForm.vehicleId === v.id ? theme.primary : theme.border, backgroundColor: fuelForm.vehicleId === v.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{v.registration_number}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Quantity (Litres)" keyboardType="numeric" value={fuelForm.quantity} onChangeText={(v) => setFuelForm((p) => ({ ...p, quantity: v }))} />
          <Input label="Price Per Litre (INR)" keyboardType="numeric" value={fuelForm.pricePerUnit} onChangeText={(v) => setFuelForm((p) => ({ ...p, pricePerUnit: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setFuelModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Log Fuel'} onPress={handleAddFuel} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={incidentModalOpen} title="Report Transport Incident" onClose={() => setIncidentModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Location" value={incidentForm.locationLabel} onChangeText={(v) => setIncidentForm((p) => ({ ...p, locationLabel: v }))} />
          <Input label="Description" value={incidentForm.description} onChangeText={(v) => setIncidentForm((p) => ({ ...p, description: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setIncidentModalOpen(false)} />
            <Button title={submitting ? 'Submitting...' : 'Report Incident'} onPress={handleAddIncident} disabled={submitting} />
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

import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Calendar,
  CheckCircle2,
  ChefHat,
  Clock,
  Download,
  Package,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
  Utensils,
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

type CanteenTab = 'overview' | 'catalog' | 'orders' | 'members' | 'inventory' | 'safety';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'PAID':
    case 'READY':
    case 'COMPLETED':
    case 'PASSED':
    case 'PUBLISHED':
      return 'success';
    case 'PLACED':
    case 'CONFIRMED':
    case 'PREPARING':
    case 'PENDING':
      return 'warning';
    case 'CANCELLED':
    case 'FAILED':
    case 'ACTION_REQUIRED':
    case 'INACTIVE':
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

export function CanteenScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<CanteenTab>('overview');
  const [qrInput, setQrInput] = useState('');
  const [qrPeriod, setQrPeriod] = useState('LUNCH');

  // Modals
  const [foodModalOpen, setFoodModalOpen] = useState(false);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [topupMember, setTopupMember] = useState<any | null>(null);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [wastageModalOpen, setWastageModalOpen] = useState(false);

  // Forms
  const [foodForm, setFoodForm] = useState({ name: '', itemCode: '', sellingPrice: '', dietaryType: 'VEG', allergens: '', allergenDataComplete: true });
  const [menuForm, setMenuForm] = useState({ menuDate: new Date().toISOString().slice(0, 10), mealPeriod: 'LUNCH', foodItemId: '', price: '', availableQty: '50' });
  const [orderForm, setOrderForm] = useState({ memberId: '', foodItemId: '', quantity: '1', paymentMode: 'CASH', mealPeriod: 'LUNCH' });
  const [memberForm, setMemberForm] = useState({ memberType: 'STUDENT', fullName: '', allergies: '', dietaryRestrictions: '' });
  const [planForm, setPlanForm] = useState({ planName: '', planType: 'MONTHLY', price: '1500' });
  const [subForm, setSubForm] = useState({
    memberId: '',
    planId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  });
  const [ingForm, setIngForm] = useState({ name: '', itemCode: '', unit: 'KG', currentStock: '25', reorderLevel: '10' });
  const [topupAmount, setTopupAmount] = useState('500');
  const [safetyForm, setSafetyForm] = useState({ checkType: 'HYGIENE', temperatureC: '', status: 'PASSED', notes: '' });
  const [wastageForm, setWastageForm] = useState({ category: 'UNSOLD_FOOD', quantity: '2', unit: 'KG', estimatedCost: '200', reason: '' });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const dashboardQuery = useQuery({ queryKey: ['canteen', 'dashboard'], queryFn: () => apiRequest<any>('/school/canteen/dashboard', { token }), enabled: !!token });
  const foodQuery = useQuery({ queryKey: ['canteen', 'food-items'], queryFn: () => apiRequest<any>('/school/canteen/food-items', { token }), enabled: !!token });
  const menusQuery = useQuery({ queryKey: ['canteen', 'menus'], queryFn: () => apiRequest<any>('/school/canteen/menus', { token }), enabled: !!token });
  const ordersQuery = useQuery({ queryKey: ['canteen', 'orders'], queryFn: () => apiRequest<any>('/school/canteen/orders', { token }), enabled: !!token });
  const membersQuery = useQuery({ queryKey: ['canteen', 'members'], queryFn: () => apiRequest<any>('/school/canteen/members', { token }), enabled: !!token });
  const plansQuery = useQuery({ queryKey: ['canteen', 'plans'], queryFn: () => apiRequest<any>('/school/canteen/meal-plans', { token }), enabled: !!token });
  const subsQuery = useQuery({ queryKey: ['canteen', 'subs'], queryFn: () => apiRequest<any>('/school/canteen/subscriptions', { token }), enabled: !!token });
  const invQuery = useQuery({ queryKey: ['canteen', 'inventory'], queryFn: () => apiRequest<any>('/school/canteen/inventory', { token }), enabled: !!token });
  const safetyQuery = useQuery({ queryKey: ['canteen', 'safety'], queryFn: () => apiRequest<any>('/school/canteen/food-safety', { token }), enabled: !!token });
  const wastageQuery = useQuery({ queryKey: ['canteen', 'wastage'], queryFn: () => apiRequest<any>('/school/canteen/wastage', { token }), enabled: !!token });

  const invalidateCanteen = () => qc.invalidateQueries({ queryKey: ['canteen'] });

  const stats = dashboardQuery.data?.stats || {};
  const recentOrders: any[] = dashboardQuery.data?.recentOrders || [];
  const lowStockAlerts: any[] = dashboardQuery.data?.lowStockAlerts || [];
  const todaysMenu: any[] = dashboardQuery.data?.todaysMenu || [];
  const foodItems: any[] = foodQuery.data?.foodItems || [];
  const menus: any[] = menusQuery.data?.menus || [];
  const orders: any[] = ordersQuery.data?.orders || [];
  const members: any[] = membersQuery.data?.members || [];
  const plans: any[] = plansQuery.data?.plans || [];
  const subscriptions: any[] = subsQuery.data?.subscriptions || [];
  const ingredients: any[] = invQuery.data?.ingredients || [];
  const safetyChecks: any[] = safetyQuery.data?.checks || [];
  const wastageRecords: any[] = wastageQuery.data?.wastage || [];

  const handleVerifyQR = async () => {
    if (!qrInput.trim()) return;
    try {
      const res = await apiRequest<any>('/school/canteen/qr/verify', {
        method: 'POST',
        token,
        body: { qrToken: qrInput.trim(), mealPeriod: qrPeriod },
      });
      toast.show({
        type: 'success',
        title: 'Meal Verified & Collected',
        message: `${res.member?.full_name} (${res.subscription?.plan_name})`,
      });
      setQrInput('');
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Verification Failed', message: err?.message || 'Cannot verify meal.' });
    }
  };

  const handleAddFood = async () => {
    if (!foodForm.name.trim() || !foodForm.itemCode.trim() || !foodForm.sellingPrice) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Name, item code and selling price are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/food-items', {
        method: 'POST',
        token,
        body: {
          name: foodForm.name.trim(),
          itemCode: foodForm.itemCode.trim(),
          sellingPrice: Number(foodForm.sellingPrice),
          dietaryType: foodForm.dietaryType,
          allergens: foodForm.allergens.split(',').map((s) => s.trim()).filter(Boolean),
          allergenDataComplete: foodForm.allergenDataComplete,
        },
      });
      toast.show({ type: 'success', title: 'Food Item Added' });
      setFoodModalOpen(false);
      setFoodForm({ name: '', itemCode: '', sellingPrice: '', dietaryType: 'VEG', allergens: '', allergenDataComplete: true });
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add food item.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishMenu = async () => {
    if (!menuForm.foodItemId) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/menus', {
        method: 'POST',
        token,
        body: {
          menuDate: menuForm.menuDate,
          mealPeriod: menuForm.mealPeriod,
          items: [{ foodItemId: menuForm.foodItemId, price: Number(menuForm.price || 0), availableQty: Number(menuForm.availableQty || 50) }],
        },
      });
      toast.show({ type: 'success', title: 'Menu Published' });
      setMenuModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not publish menu.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateOrder = async () => {
    if (!orderForm.memberId || !orderForm.foodItemId) {
      toast.show({ type: 'error', title: 'Missing selection', message: 'Select member and food item.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>('/school/canteen/orders', {
        method: 'POST',
        token,
        body: {
          memberId: orderForm.memberId,
          mealPeriod: orderForm.mealPeriod,
          paymentMode: orderForm.paymentMode,
          items: [{ foodItemId: orderForm.foodItemId, quantity: Number(orderForm.quantity || 1) }],
          idempotencyKey: `ord-${orderForm.memberId}-${Date.now()}`,
        },
      });
      toast.show({ type: 'success', title: 'Order Placed', message: `Order #: ${res.order?.order_number}` });
      setOrderModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Order Blocked', message: err?.message || 'Could not place order.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleKitchenStatus = async (orderId: string, status: string) => {
    try {
      await apiRequest(`/school/canteen/orders/${orderId}/status`, { method: 'PATCH', token, body: { status } });
      toast.show({ type: 'success', title: `Order ${status}` });
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not update status.' });
    }
  };

  const handleAddMember = async () => {
    if (!memberForm.fullName.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/members', {
        method: 'POST',
        token,
        body: {
          memberType: memberForm.memberType,
          fullName: memberForm.fullName.trim(),
          allergies: memberForm.allergies.split(',').map((s) => s.trim()).filter(Boolean),
          dietaryRestrictions: memberForm.dietaryRestrictions || undefined,
        },
      });
      toast.show({ type: 'success', title: 'Canteen Member Registered' });
      setMemberModalOpen(false);
      setMemberForm({ memberType: 'STUDENT', fullName: '', allergies: '', dietaryRestrictions: '' });
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add member.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWalletTopup = async () => {
    if (!topupMember) return;
    setSubmitting(true);
    try {
      await apiRequest(`/school/canteen/members/${topupMember.id}/wallet-topup`, {
        method: 'POST',
        token,
        body: { amount: Number(topupAmount), idempotencyKey: `top-${topupMember.id}-${Date.now()}` },
      });
      toast.show({ type: 'success', title: 'Wallet Topped Up' });
      setTopupMember(null);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Top-up failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddPlan = async () => {
    if (!planForm.planName.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/meal-plans', { method: 'POST', token, body: planForm });
      toast.show({ type: 'success', title: 'Meal Plan Created' });
      setPlanModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not create plan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubscribe = async () => {
    if (!subForm.memberId || !subForm.planId) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/subscriptions', { method: 'POST', token, body: subForm });
      toast.show({ type: 'success', title: 'Subscription Activated' });
      setSubModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not activate subscription.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddIngredient = async () => {
    if (!ingForm.name.trim() || !ingForm.itemCode.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/inventory', { method: 'POST', token, body: ingForm });
      toast.show({ type: 'success', title: 'Ingredient Added' });
      setIngModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not add ingredient.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSafety = async () => {
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/food-safety', { method: 'POST', token, body: safetyForm });
      toast.show({ type: 'success', title: 'Hygiene Check Recorded' });
      setSafetyModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not record check.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddWastage = async () => {
    setSubmitting(true);
    try {
      await apiRequest('/school/canteen/wastage', { method: 'POST', token, body: wastageForm });
      toast.show({ type: 'success', title: 'Wastage Logged' });
      setWastageModalOpen(false);
      invalidateCanteen();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not log wastage.' });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: CanteenTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'catalog', label: 'Food & Menus' },
    { key: 'orders', label: 'Orders & Kitchen' },
    { key: 'members', label: 'Members, Plans & QR' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'safety', label: 'Safety, Wastage & Reports' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '18.8%';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Canteen & Food Management</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            Manage food catalog, daily menus, kitchen orders, QR meal verification, meal wallets, inventory, and food safety.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Add Food" icon={<Plus size={16} color="#fff" />} onPress={() => setFoodModalOpen(true)} />
          <Button title="Create Order" variant="secondary" icon={<ShoppingBag size={16} color={theme.text} />} onPress={() => setOrderModalOpen(true)} />
          <Button title="Publish Menu" variant="outline" icon={<Calendar size={16} color={theme.primary} />} onPress={() => setMenuModalOpen(true)} />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ width: cardWidth }}><Skeleton height={92} /></View>
          ))}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Today's Orders" value={String(stats.todaysOrders ?? 0)} icon={<ShoppingBag size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Today's Sales" value={formatINR(stats.todaysSales)} icon={<Banknote size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending Kitchen" value={String(stats.pendingOrders ?? 0)} icon={<ChefHat size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Meals Prepared" value={String(stats.mealsPrepared ?? 0)} icon={<Utensils size={18} color={theme.primary} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Meals Distributed" value={String(stats.mealsDistributed ?? 0)} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Active Meal Plans" value={String(stats.activeSubscriptions ?? 0)} icon={<Users size={18} color={theme.primary} />} tone="purple" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Low Stock" value={String(stats.lowStockIngredients ?? 0)} icon={<AlertTriangle size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Out of Stock" value={String(stats.outOfStockItems ?? 0)} icon={<Package size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Today's Wastage" value={formatINR(stats.todaysWastage)} icon={<Trash2 size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending Payments" value={formatINR(stats.pendingPayments)} icon={<Wallet size={18} color={theme.warning} />} tone="warning" /></View>
        </View>
      )}

      {/* QR Meal Verification Bar */}
      <Card style={{ padding: SPACING.md, gap: SPACING.sm }}>
        <View style={{ flexDirection: isMobile ? 'column' : 'row', gap: SPACING.sm, alignItems: isMobile ? 'stretch' : 'center' }}>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="Scan QR Token or Member # (e.g. CMEM-2026-000001) to verify meal..."
              value={qrInput}
              onChangeText={setQrInput}
              leftIcon={<QrCode size={16} color={theme.textMuted} />}
            />
          </View>
          <Button title={`Verify ${qrPeriod} Meal`} icon={<CheckCircle2 size={15} color="#fff" />} onPress={handleVerifyQR} />
        </View>
      </Card>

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
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Today's Published Menu</Text>
            {todaysMenu.length === 0 ? (
              <EmptyState title="No menu published today" description="Click Publish Menu to schedule today's breakfast, lunch, or snacks." />
            ) : (
              todaysMenu.map((m, idx) => (
                <View key={idx} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{m.name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{m.meal_period} • {m.sold_qty}/{m.available_qty} sold</Text>
                  </View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>{formatINR(m.price)}</Text>
                </View>
              ))
            )}
          </Card>

          <Card style={{ flex: 1.3, padding: SPACING.lg, gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Recent Orders & Low Stock Alerts</Text>
            {lowStockAlerts.length > 0 && (
              <View style={{ gap: SPACING.xs }}>
                <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color: theme.danger }}>LOW STOCK INGREDIENTS</Text>
                {lowStockAlerts.map((ing) => (
                  <View key={ing.id} style={[styles.listRow, { borderColor: theme.warning }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>{ing.name} ({ing.current_stock} {ing.unit})</Text>
                    <Badge label="REORDER" tone="warning" />
                  </View>
                ))}
              </View>
            )}
            {recentOrders.length === 0 ? (
              <EmptyState title="No orders today" description="Create an order to see live kitchen progress." />
            ) : (
              recentOrders.map((o) => (
                <View key={o.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{o.order_number} • {o.member_name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{o.meal_period} • {formatINR(o.total_amount)} ({o.payment_mode})</Text>
                  </View>
                  <Badge label={o.status} tone={statusTone(o.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* FOOD & MENUS */}
      {activeTab === 'catalog' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Food Catalog</Text>
              <Button title="Add Food Item" size="sm" icon={<Plus size={15} color="#fff" />} onPress={() => setFoodModalOpen(true)} />
            </View>
            {foodItems.length === 0 ? (
              <EmptyState title="No food items" description="Add vegetarian, vegan, or custom school canteen items." />
            ) : (
              foodItems.map((f) => (
                <View key={f.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{f.name} ({f.item_code})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {f.dietary_type} • Prep {f.prep_time_min}m {Array.isArray(f.allergens) && f.allergens.length > 0 ? `• Allergens: ${f.allergens.join(', ')}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.primary }}>{formatINR(f.selling_price)}</Text>
                    <Badge label={f.is_available ? 'AVAILABLE' : 'SOLD OUT'} tone={f.is_available ? 'success' : 'danger'} />
                  </View>
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Scheduled Menus</Text>
              <Button title="Publish Menu" size="sm" icon={<Calendar size={14} color="#fff" />} onPress={() => setMenuModalOpen(true)} />
            </View>
            {menus.length === 0 ? (
              <EmptyState title="No menus scheduled" description="Publish a daily menu for Breakfast, Lunch, or Snacks." />
            ) : (
              menus.map((m) => (
                <View key={m.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{String(m.menu_date).slice(0, 10)} • {m.meal_period}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{Array.isArray(m.items) ? m.items.length : 0} item(s)</Text>
                  </View>
                  <Badge label={m.status} tone={statusTone(m.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* ORDERS & KITCHEN */}
      {activeTab === 'orders' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Orders & Kitchen Display</Text>
            <Button title="Create Order" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setOrderModalOpen(true)} />
          </View>
          {orders.length === 0 ? (
            <EmptyState title="No orders yet" description="Create a student or staff meal order." />
          ) : (
            orders.map((o) => (
              <View key={o.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{o.order_number} • {o.member_name}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{o.meal_period} • {formatINR(o.total_amount)} • {o.payment_mode}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                  <Badge label={o.status} tone={statusTone(o.status)} />
                  {o.status === 'PLACED' && <Button title="Prepare" size="sm" onPress={() => handleKitchenStatus(o.id, 'PREPARING')} />}
                  {o.status === 'PREPARING' && <Button title="Ready" size="sm" onPress={() => handleKitchenStatus(o.id, 'READY')} />}
                  {o.status === 'READY' && <Button title="Complete" size="sm" onPress={() => handleKitchenStatus(o.id, 'COMPLETED')} />}
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      {/* MEMBERS, PLANS & QR */}
      {activeTab === 'members' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Canteen Members & Meal Wallets</Text>
              <Button title="Add Member" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setMemberModalOpen(true)} />
            </View>
            {members.length === 0 ? (
              <EmptyState title="No canteen members" description="Register students or staff for meal plans, wallets, and QR cards." />
            ) : (
              members.map((m) => (
                <View key={m.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{m.full_name} ({m.member_number})</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {m.member_type} • Wallet: {formatINR(m.wallet_balance)} • QR: {m.qr_token}
                    </Text>
                  </View>
                  <Button title="Top-up Wallet" size="sm" variant="outline" onPress={() => setTopupMember(m)} />
                </View>
              ))
            )}
          </Card>

          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Meal Plans & Subscriptions</Text>
              <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                <Button title="New Plan" size="sm" variant="secondary" onPress={() => setPlanModalOpen(true)} />
                <Button title="Subscribe Member" size="sm" onPress={() => setSubModalOpen(true)} />
              </View>
            </View>
            {subscriptions.length === 0 ? (
              <EmptyState title="No active subscriptions" description="Create a meal plan and assign a member." />
            ) : (
              subscriptions.map((s) => (
                <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{s.member_name} • {s.plan_name}</Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{String(s.start_date).slice(0, 10)} → {String(s.end_date).slice(0, 10)}</Text>
                  </View>
                  <Badge label={s.status} tone={statusTone(s.status)} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      {/* INVENTORY */}
      {activeTab === 'inventory' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Ingredient & Stock Inventory</Text>
            <Button title="Add Ingredient" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setIngModalOpen(true)} />
          </View>
          {ingredients.length === 0 ? (
            <EmptyState title="No ingredients tracked" description="Add kitchen ingredients with reorder levels and expiry dates." />
          ) : (
            ingredients.map((ing) => (
              <View key={ing.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{ing.name} ({ing.item_code})</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    Stock: {ing.current_stock} {ing.unit} (Reorder at {ing.reorder_level})
                  </Text>
                </View>
                <Badge label={Number(ing.current_stock) <= Number(ing.reorder_level) ? 'LOW' : 'OK'} tone={Number(ing.current_stock) <= Number(ing.reorder_level) ? 'warning' : 'success'} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* SAFETY, WASTAGE & REPORTS */}
      {activeTab === 'safety' && (
        <View style={{ gap: SPACING.lg }}>
          <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
            <View style={styles.sectionHeader}>
              <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Food Safety, Hygiene & Wastage</Text>
              <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                <Button title="Hygiene Check" size="sm" variant="secondary" icon={<ShieldCheck size={14} color={theme.text} />} onPress={() => setSafetyModalOpen(true)} />
                <Button title="Log Wastage" size="sm" variant="danger" icon={<Trash2 size={14} color="#fff" />} onPress={() => setWastageModalOpen(true)} />
              </View>
            </View>
            <Text style={{ fontSize: 12, color: theme.textMuted }}>
              Safety checks logged: {safetyChecks.length} • Wastage entries: {wastageRecords.length}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
              <Button
                title="Export Orders CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'canteen-orders.csv',
                    ['Order #', 'Member', 'Meal Period', 'Total', 'Mode', 'Status'],
                    orders.map((o) => [o.order_number, o.member_name, o.meal_period, o.total_amount, o.payment_mode, o.status]),
                  )
                }
              />
              <Button
                title="Export Inventory CSV"
                variant="outline"
                icon={<Download size={15} color={theme.primary} />}
                onPress={() =>
                  downloadCsv(
                    'canteen-inventory.csv',
                    ['Name', 'Code', 'Stock', 'Unit', 'Reorder Level'],
                    ingredients.map((i) => [i.name, i.item_code, i.current_stock, i.unit, i.reorder_level]),
                  )
                }
              />
            </View>
          </Card>
        </View>
      )}

      {/* MODALS */}
      <ModalDialog visible={foodModalOpen} title="Add Food Item" onClose={() => setFoodModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Food Name" value={foodForm.name} onChangeText={(v) => setFoodForm((p) => ({ ...p, name: v }))} />
          <Input label="Item Code" value={foodForm.itemCode} onChangeText={(v) => setFoodForm((p) => ({ ...p, itemCode: v.toUpperCase() }))} />
          <Input label="Selling Price (INR)" keyboardType="numeric" value={foodForm.sellingPrice} onChangeText={(v) => setFoodForm((p) => ({ ...p, sellingPrice: v }))} />
          <Input label="Allergens (Comma-separated, optional)" placeholder="e.g., Peanuts, Milk" value={foodForm.allergens} onChangeText={(v) => setFoodForm((p) => ({ ...p, allergens: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setFoodModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Add Food'} onPress={handleAddFood} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={menuModalOpen} title="Publish Daily Menu" onClose={() => setMenuModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Menu Date (YYYY-MM-DD)" value={menuForm.menuDate} onChangeText={(v) => setMenuForm((p) => ({ ...p, menuDate: v }))} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {foodItems.map((f) => (
              <Pressable key={f.id} onPress={() => setMenuForm((p) => ({ ...p, foodItemId: f.id, price: String(f.selling_price) }))} style={[styles.chip, { borderColor: menuForm.foodItemId === f.id ? theme.primary : theme.border, backgroundColor: menuForm.foodItemId === f.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{f.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Menu Price (INR)" keyboardType="numeric" value={menuForm.price} onChangeText={(v) => setMenuForm((p) => ({ ...p, price: v }))} />
          <Input label="Available Quantity" keyboardType="numeric" value={menuForm.availableQty} onChangeText={(v) => setMenuForm((p) => ({ ...p, availableQty: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setMenuModalOpen(false)} />
            <Button title={submitting ? 'Publishing...' : 'Publish Menu'} onPress={handlePublishMenu} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={orderModalOpen} title="Create Canteen Order" onClose={() => setOrderModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Text style={styles.selectLabel(theme.text)}>Select Member</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {members.map((m) => (
              <Pressable key={m.id} onPress={() => setOrderForm((p) => ({ ...p, memberId: m.id }))} style={[styles.chip, { borderColor: orderForm.memberId === m.id ? theme.primary : theme.border, backgroundColor: orderForm.memberId === m.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{m.full_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.selectLabel(theme.text)}>Select Food Item</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {foodItems.map((f) => (
              <Pressable key={f.id} onPress={() => setOrderForm((p) => ({ ...p, foodItemId: f.id }))} style={[styles.chip, { borderColor: orderForm.foodItemId === f.id ? theme.primary : theme.border, backgroundColor: orderForm.foodItemId === f.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{f.name} ({formatINR(f.selling_price)})</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Input label="Quantity" keyboardType="numeric" value={orderForm.quantity} onChangeText={(v) => setOrderForm((p) => ({ ...p, quantity: v }))} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['CASH', 'UPI', 'WALLET'].map((pm) => (
              <Pressable key={pm} onPress={() => setOrderForm((p) => ({ ...p, paymentMode: pm }))} style={[styles.chip, { borderColor: orderForm.paymentMode === pm ? theme.primary : theme.border, backgroundColor: orderForm.paymentMode === pm ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{pm}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setOrderModalOpen(false)} />
            <Button title={submitting ? 'Placing...' : 'Place Order'} onPress={handleCreateOrder} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={memberModalOpen} title="Register Canteen Member" onClose={() => setMemberModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Full Name" value={memberForm.fullName} onChangeText={(v) => setMemberForm((p) => ({ ...p, fullName: v }))} />
          <Input label="Allergies (Comma-separated, optional)" value={memberForm.allergies} onChangeText={(v) => setMemberForm((p) => ({ ...p, allergies: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setMemberModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Register'} onPress={handleAddMember} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={!!topupMember} title="Meal Wallet Top-Up" onClose={() => setTopupMember(null)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Amount (INR)" keyboardType="numeric" value={topupAmount} onChangeText={setTopupAmount} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setTopupMember(null)} />
            <Button title={submitting ? 'Adding...' : 'Add Balance'} onPress={handleWalletTopup} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={planModalOpen} title="Create Meal Plan" onClose={() => setPlanModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Plan Name" value={planForm.planName} onChangeText={(v) => setPlanForm((p) => ({ ...p, planName: v }))} />
          <Input label="Price (INR)" keyboardType="numeric" value={planForm.price} onChangeText={(v) => setPlanForm((p) => ({ ...p, price: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setPlanModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Create Plan'} onPress={handleAddPlan} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={subModalOpen} title="Subscribe Member to Meal Plan" onClose={() => setSubModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {members.map((m) => (
              <Pressable key={m.id} onPress={() => setSubForm((p) => ({ ...p, memberId: m.id }))} style={[styles.chip, { borderColor: subForm.memberId === m.id ? theme.primary : theme.border, backgroundColor: subForm.memberId === m.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{m.full_name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {plans.map((pl) => (
              <Pressable key={pl.id} onPress={() => setSubForm((p) => ({ ...p, planId: pl.id }))} style={[styles.chip, { borderColor: subForm.planId === pl.id ? theme.primary : theme.border, backgroundColor: subForm.planId === pl.id ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{pl.plan_name} ({formatINR(pl.price)})</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setSubModalOpen(false)} />
            <Button title={submitting ? 'Activating...' : 'Activate Subscription'} onPress={handleSubscribe} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={ingModalOpen} title="Add Kitchen Ingredient" onClose={() => setIngModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Ingredient Name" value={ingForm.name} onChangeText={(v) => setIngForm((p) => ({ ...p, name: v }))} />
          <Input label="Item Code" value={ingForm.itemCode} onChangeText={(v) => setIngForm((p) => ({ ...p, itemCode: v.toUpperCase() }))} />
          <Input label="Opening Stock" keyboardType="numeric" value={ingForm.currentStock} onChangeText={(v) => setIngForm((p) => ({ ...p, currentStock: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setIngModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Add Ingredient'} onPress={handleAddIngredient} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={safetyModalOpen} title="Record Food Safety / Hygiene Check" onClose={() => setSafetyModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Temperature (°C, Optional)" keyboardType="numeric" value={safetyForm.temperatureC} onChangeText={(v) => setSafetyForm((p) => ({ ...p, temperatureC: v }))} />
          <Input label="Notes" value={safetyForm.notes} onChangeText={(v) => setSafetyForm((p) => ({ ...p, notes: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setSafetyModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Check'} onPress={handleAddSafety} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      <ModalDialog visible={wastageModalOpen} title="Log Food Wastage" onClose={() => setWastageModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Quantity" keyboardType="numeric" value={wastageForm.quantity} onChangeText={(v) => setWastageForm((p) => ({ ...p, quantity: v }))} />
          <Input label="Estimated Cost (INR)" keyboardType="numeric" value={wastageForm.estimatedCost} onChangeText={(v) => setWastageForm((p) => ({ ...p, estimatedCost: v }))} />
          <Input label="Reason" value={wastageForm.reason} onChangeText={(v) => setWastageForm((p) => ({ ...p, reason: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setWastageModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Log Wastage'} onPress={handleAddWastage} disabled={submitting} />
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

const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  calculateOrderTotalsPaise,
  checkStockAvailability,
  fromPaise,
  generateCanteenNumber,
  generateCanteenQRToken,
  toPaise,
  validateAllergenConflict,
  validateWalletDebit,
} = require('../utils/canteenEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('canteen.dashboard.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [ordersRes, subsRes, ingRes, itemsRes, wasteRes, recentOrdersRes, lowStockRes, todayMenuRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE order_date = CURRENT_DATE)::int AS todays_orders,
         COALESCE(SUM(total_amount) FILTER (WHERE order_date = CURRENT_DATE AND payment_status = 'PAID'), 0)::numeric(12,2) AS todays_sales,
         COUNT(*) FILTER (WHERE status IN ('PLACED', 'CONFIRMED', 'PREPARING'))::int AS pending_orders,
         COUNT(*) FILTER (WHERE order_date = CURRENT_DATE AND status IN ('READY', 'COMPLETED'))::int AS meals_prepared,
         COUNT(*) FILTER (WHERE order_date = CURRENT_DATE AND status = 'COMPLETED')::int AS meals_distributed,
         COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'PENDING' AND status != 'CANCELLED'), 0)::numeric(12,2) AS pending_payments
       FROM canteen_orders WHERE school_id = $1`,
      [schoolId]
    ),
    query(`SELECT COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_subs FROM canteen_subscriptions WHERE school_id = $1`, [schoolId]),
    query(`SELECT COUNT(*) FILTER (WHERE current_stock <= reorder_level)::int AS low_stock FROM canteen_ingredients WHERE school_id = $1 AND status = 'ACTIVE'`, [schoolId]),
    query(`SELECT COUNT(*) FILTER (WHERE is_available = FALSE)::int AS out_of_stock FROM canteen_food_items WHERE school_id = $1 AND status = 'ACTIVE'`, [schoolId]),
    query(
      `SELECT COALESCE(SUM(estimated_cost), 0)::numeric(12,2) AS todays_wastage
       FROM canteen_wastage_records WHERE school_id = $1 AND wastage_date = CURRENT_DATE`,
      [schoolId]
    ),
    query(
      `SELECT o.*, m.full_name AS member_name, m.member_number
       FROM canteen_orders o
       JOIN canteen_members m ON m.id = o.member_id
       WHERE o.school_id = $1
       ORDER BY o.created_at DESC LIMIT 10`,
      [schoolId]
    ),
    query(
      `SELECT * FROM canteen_ingredients WHERE school_id = $1 AND current_stock <= reorder_level ORDER BY current_stock ASC LIMIT 10`,
      [schoolId]
    ),
    query(
      `SELECT m.meal_period, f.name, mi.price, mi.available_qty, mi.sold_qty, mi.is_sold_out
       FROM canteen_menus m
       JOIN canteen_menu_items mi ON mi.menu_id = m.id
       JOIN canteen_food_items f ON f.id = mi.food_item_id
       WHERE m.school_id = $1 AND m.menu_date = CURRENT_DATE AND m.status = 'PUBLISHED'
       ORDER BY m.meal_period ASC, f.name ASC`,
      [schoolId]
    ),
  ]);

  res.json({
    stats: {
      todaysOrders: ordersRes.rows[0]?.todays_orders || 0,
      todaysSales: Number(ordersRes.rows[0]?.todays_sales || 0),
      pendingOrders: ordersRes.rows[0]?.pending_orders || 0,
      mealsPrepared: ordersRes.rows[0]?.meals_prepared || 0,
      mealsDistributed: ordersRes.rows[0]?.meals_distributed || 0,
      activeSubscriptions: subsRes.rows[0]?.active_subs || 0,
      lowStockIngredients: ingRes.rows[0]?.low_stock || 0,
      outOfStockItems: itemsRes.rows[0]?.out_of_stock || 0,
      todaysWastage: Number(wasteRes.rows[0]?.todays_wastage || 0),
      pendingPayments: Number(ordersRes.rows[0]?.pending_payments || 0),
    },
    recentOrders: recentOrdersRes.rows,
    lowStockAlerts: lowStockRes.rows,
    todaysMenu: todayMenuRes.rows,
  });
});

// ==================== PROFILES, CATEGORIES, FOOD ITEMS ====================

router.get('/profiles', requirePermission('canteen.profile.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_profiles WHERE school_id = $1 ORDER BY created_at DESC`, [req.user.school_id]);
  res.json({ profiles: r.rows });
});

router.post('/profiles', requirePermission('canteen.profile.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(150),
    code: z.string().min(2).max(40),
    location: z.string().optional(),
    contactPerson: z.string().optional(),
    contactPhone: z.string().optional(),
    operatingHours: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_profiles (school_id, name, code, location, contact_person, contact_phone, operating_hours)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.user.school_id, d.name.trim(), d.code.trim().toUpperCase(), d.location || null, d.contactPerson || null, d.contactPhone || null, d.operatingHours || null]
  );
  res.status(201).json({ profile: r.rows[0] });
});

router.get('/categories', requirePermission('canteen.food-items.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_categories WHERE school_id = $1 ORDER BY display_order ASC, name ASC`, [req.user.school_id]);
  res.json({ categories: r.rows });
});

router.post('/categories', requirePermission('canteen.categories.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ name: z.string().min(2).max(120), description: z.string().optional() });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_categories (school_id, name, description) VALUES ($1,$2,$3)
     ON CONFLICT (school_id, name) DO UPDATE SET description = EXCLUDED.description RETURNING *`,
    [req.user.school_id, d.name.trim(), d.description || null]
  );
  res.status(201).json({ category: r.rows[0] });
});

router.get('/food-items', requirePermission('canteen.food-items.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT f.*, c.name AS category_name
     FROM canteen_food_items f
     LEFT JOIN canteen_categories c ON c.id = f.category_id
     WHERE f.school_id = $1 ORDER BY f.created_at DESC LIMIT 300`,
    [req.user.school_id]
  );
  res.json({ foodItems: r.rows });
});

router.post('/food-items', requirePermission('canteen.food-items.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(160),
    itemCode: z.string().min(2).max(50),
    categoryId: z.string().uuid().optional().or(z.literal('')),
    sellingPrice: z.coerce.number().nonnegative(),
    costPrice: z.coerce.number().nonnegative().default(0),
    dietaryType: z.enum(['VEG', 'NON_VEG', 'VEGAN', 'JAIN', 'EGG']).default('VEG'),
    allergens: z.array(z.string()).default([]),
    allergenDataComplete: z.boolean().default(false),
    prepTimeMin: z.coerce.number().int().positive().default(10),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_food_items (
       school_id, category_id, name, item_code, selling_price, cost_price,
       dietary_type, allergens, allergen_data_complete, prep_time_min
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      req.user.school_id,
      d.categoryId || null,
      d.name.trim(),
      d.itemCode.trim().toUpperCase(),
      fromPaise(toPaise(d.sellingPrice)),
      fromPaise(toPaise(d.costPrice)),
      d.dietaryType,
      JSON.stringify(d.allergens),
      d.allergenDataComplete,
      d.prepTimeMin,
    ]
  );
  res.status(201).json({ foodItem: r.rows[0] });
});

// ==================== MENUS ====================

router.get('/menus', requirePermission('canteen.menus.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT m.*,
            COALESCE(json_agg(json_build_object(
              'id', mi.id, 'food_item_id', mi.food_item_id, 'name', f.name,
              'price', mi.price, 'available_qty', mi.available_qty, 'sold_qty', mi.sold_qty, 'is_sold_out', mi.is_sold_out
            )) FILTER (WHERE mi.id IS NOT NULL), '[]') AS items
     FROM canteen_menus m
     LEFT JOIN canteen_menu_items mi ON mi.menu_id = m.id
     LEFT JOIN canteen_food_items f ON f.id = mi.food_item_id
     WHERE m.school_id = $1
     GROUP BY m.id
     ORDER BY m.menu_date DESC LIMIT 50`,
    [req.user.school_id]
  );
  res.json({ menus: r.rows });
});

router.post('/menus', requirePermission('canteen.menus.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    menuDate: z.string().default(new Date().toISOString().slice(0, 10)),
    mealPeriod: z.enum(['BREAKFAST', 'MORNING_SNACKS', 'LUNCH', 'EVENING_SNACKS', 'SPECIAL']).default('LUNCH'),
    items: z.array(z.object({ foodItemId: z.string().uuid(), price: z.coerce.number().nonnegative(), availableQty: z.coerce.number().int().positive().default(50) })).min(1),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const menu = await withTransaction(async (client) => {
    const mRes = await client.query(
      `INSERT INTO canteen_menus (school_id, menu_date, meal_period, status)
       VALUES ($1,$2,$3,'PUBLISHED')
       ON CONFLICT (school_id, menu_date, meal_period, counter_id) DO UPDATE SET status = 'PUBLISHED'
       RETURNING *`,
      [schoolId, d.menuDate, d.mealPeriod]
    );
    const createdMenu = mRes.rows[0];
    for (const it of d.items) {
      await client.query(
        `INSERT INTO canteen_menu_items (school_id, menu_id, food_item_id, price, available_qty)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (menu_id, food_item_id) DO UPDATE SET price = EXCLUDED.price, available_qty = EXCLUDED.available_qty`,
        [schoolId, createdMenu.id, it.foodItemId, fromPaise(toPaise(it.price)), it.availableQty]
      );
    }
    return createdMenu;
  });
  res.status(201).json({ menu });
});

// ==================== INVENTORY & PROCUREMENT ====================

router.get('/inventory', requirePermission('canteen.inventory.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_ingredients WHERE school_id = $1 ORDER BY name ASC LIMIT 300`, [req.user.school_id]);
  res.json({ ingredients: r.rows });
});

router.post('/inventory', requirePermission('canteen.inventory.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(160),
    itemCode: z.string().min(2).max(50),
    category: z.string().default('OTHER'),
    unit: z.string().default('KG'),
    currentStock: z.coerce.number().nonnegative().default(0),
    reorderLevel: z.coerce.number().nonnegative().default(10),
    purchasePrice: z.coerce.number().nonnegative().default(0),
    expiryDate: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const ing = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO canteen_ingredients (school_id, name, item_code, category, unit, current_stock, reorder_level, purchase_price, expiry_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [schoolId, d.name.trim(), d.itemCode.trim().toUpperCase(), d.category, d.unit, d.currentStock, d.reorderLevel, fromPaise(toPaise(d.purchasePrice)), d.expiryDate || null]
    );
    if (d.currentStock > 0) {
      await client.query(
        `INSERT INTO canteen_stock_movements (school_id, ingredient_id, movement_type, quantity_delta, balance_after, reference_note, created_by)
         VALUES ($1,$2,'OPENING_STOCK',$3,$3,'Initial stock',$4)`,
        [schoolId, ins.rows[0].id, d.currentStock, req.user.id]
      );
    }
    return ins.rows[0];
  });
  res.status(201).json({ ingredient: ing });
});

router.post('/inventory/adjust', requirePermission('canteen.inventory.adjust'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    ingredientId: z.string().uuid(),
    quantityDelta: z.coerce.number(),
    movementType: z.enum(['ADDITION', 'CONSUMPTION', 'ADJUSTMENT', 'WASTAGE']).default('ADJUSTMENT'),
    referenceNote: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM canteen_ingredients WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      d.ingredientId,
      schoolId,
    ]);
    if (curRes.rows.length === 0) throw Object.assign(new Error('Ingredient not found'), { status: 404 });
    const ing = curRes.rows[0];
    const newBal = Number(ing.current_stock) + Number(d.quantityDelta);
    if (newBal < 0) throw Object.assign(new Error('Negative stock is not allowed'), { status: 400 });

    const up = await client.query(`UPDATE canteen_ingredients SET current_stock = $1 WHERE id = $2 RETURNING *`, [newBal, ing.id]);
    await client.query(
      `INSERT INTO canteen_stock_movements (school_id, ingredient_id, movement_type, quantity_delta, balance_after, reference_note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [schoolId, ing.id, d.movementType, d.quantityDelta, newBal, d.referenceNote || null, req.user.id]
    );
    return up.rows[0];
  });
  res.json({ ingredient: updated });
});

// ==================== MEMBERS, WALLET, PLANS & SUBSCRIPTIONS ====================

router.get('/members', requirePermission('canteen.members.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_members WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [req.user.school_id]);
  res.json({ members: r.rows });
});

router.post('/members', requirePermission('canteen.members.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    memberType: z.enum(['STUDENT', 'TEACHER', 'STAFF', 'OTHER']).default('STUDENT'),
    studentId: z.string().uuid().optional().or(z.literal('')),
    employeeId: z.string().uuid().optional().or(z.literal('')),
    fullName: z.string().min(2).max(160),
    allergies: z.array(z.string()).default([]),
    dietaryRestrictions: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const member = await withTransaction(async (client) => {
    const sch = await client.query(`SELECT code FROM schools WHERE id = $1`, [schoolId]);
    const memberNumber = await generateCanteenNumber(client, schoolId, 'MEMBER', 'CMEM');
    const qrToken = generateCanteenQRToken({ schoolCode: sch.rows[0]?.code || 'SCH', memberNumber });
    const ins = await client.query(
      `INSERT INTO canteen_members (school_id, member_number, member_type, student_id, employee_id, full_name, qr_token, allergies, dietary_restrictions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [schoolId, memberNumber, d.memberType, d.studentId || null, d.employeeId || null, d.fullName.trim(), qrToken, JSON.stringify(d.allergies), d.dietaryRestrictions || null]
    );
    return ins.rows[0];
  });
  res.status(201).json({ member });
});

router.post('/members/:id/wallet-topup', requirePermission('canteen.wallet.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ amount: z.coerce.number().positive(), referenceNote: z.string().optional(), idempotencyKey: z.string().optional() });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const member = await withTransaction(async (client) => {
    if (d.idempotencyKey) {
      const dup = await client.query(`SELECT id FROM canteen_wallet_transactions WHERE school_id = $1 AND idempotency_key = $2 LIMIT 1`, [
        schoolId,
        d.idempotencyKey,
      ]);
      if (dup.rows.length > 0) {
        const m = await client.query(`SELECT * FROM canteen_members WHERE id = $1`, [req.params.id]);
        return m.rows[0];
      }
    }
    const cur = await client.query(`SELECT * FROM canteen_members WHERE id = $1 AND school_id = $2 FOR UPDATE`, [req.params.id, schoolId]);
    if (cur.rows.length === 0) throw Object.assign(new Error('Canteen member not found'), { status: 404 });

    const newBalPaise = toPaise(cur.rows[0].wallet_balance) + toPaise(d.amount);
    const up = await client.query(`UPDATE canteen_members SET wallet_balance = $1 WHERE id = $2 RETURNING *`, [
      fromPaise(newBalPaise),
      cur.rows[0].id,
    ]);
    await client.query(
      `INSERT INTO canteen_wallet_transactions (school_id, member_id, tx_type, amount, balance_after, reference_note, idempotency_key, created_by)
       VALUES ($1,$2,'TOPUP',$3,$4,$5,$6,$7)`,
      [schoolId, cur.rows[0].id, fromPaise(toPaise(d.amount)), fromPaise(newBalPaise), d.referenceNote || 'Counter Top-up', d.idempotencyKey || null, req.user.id]
    );
    return up.rows[0];
  });
  res.json({ member });
});

router.get('/meal-plans', requirePermission('canteen.subscriptions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_meal_plans WHERE school_id = $1 ORDER BY created_at DESC`, [req.user.school_id]);
  res.json({ plans: r.rows });
});

router.post('/meal-plans', requirePermission('canteen.subscriptions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    planName: z.string().min(2).max(150),
    planType: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM']).default('MONTHLY'),
    mealPeriods: z.array(z.string()).default(['LUNCH']),
    price: z.coerce.number().nonnegative(),
    dailyAllowance: z.coerce.number().int().positive().default(1),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_meal_plans (school_id, plan_name, plan_type, meal_periods, price, daily_allowance)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.user.school_id, d.planName.trim(), d.planType, JSON.stringify(d.mealPeriods), fromPaise(toPaise(d.price)), d.dailyAllowance]
  );
  res.status(201).json({ plan: r.rows[0] });
});

router.get('/subscriptions', requirePermission('canteen.subscriptions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT s.*, m.full_name AS member_name, m.member_number, p.plan_name
     FROM canteen_subscriptions s
     JOIN canteen_members m ON m.id = s.member_id
     JOIN canteen_meal_plans p ON p.id = s.plan_id
     WHERE s.school_id = $1 ORDER BY s.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ subscriptions: r.rows });
});

router.post('/subscriptions', requirePermission('canteen.subscriptions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ memberId: z.string().uuid(), planId: z.string().uuid(), startDate: z.string(), endDate: z.string() });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const sub = await withTransaction(async (client) => {
    const dup = await client.query(
      `SELECT id FROM canteen_subscriptions WHERE school_id = $1 AND member_id = $2 AND plan_id = $3 AND status = 'ACTIVE'`,
      [schoolId, d.memberId, d.planId]
    );
    if (dup.rows.length > 0) throw Object.assign(new Error('Member already has an active subscription for this plan'), { status: 409 });

    const pRes = await client.query(`SELECT * FROM canteen_meal_plans WHERE id = $1 AND school_id = $2`, [d.planId, schoolId]);
    if (pRes.rows.length === 0) throw Object.assign(new Error('Meal plan not found'), { status: 404 });

    const ins = await client.query(
      `INSERT INTO canteen_subscriptions (school_id, member_id, plan_id, start_date, end_date, price_paid, status)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE') RETURNING *`,
      [schoolId, d.memberId, d.planId, d.startDate, d.endDate, pRes.rows[0].price]
    );
    return ins.rows[0];
  });
  res.status(201).json({ subscription: sub });
});

// ==================== ORDERS & KITCHEN ====================

router.get('/orders', requirePermission('canteen.orders.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT o.*, m.full_name AS member_name, m.member_number
     FROM canteen_orders o
     JOIN canteen_members m ON m.id = o.member_id
     WHERE o.school_id = $1 ORDER BY o.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ orders: r.rows });
});

router.post('/orders', requirePermission('canteen.orders.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    memberId: z.string().uuid(),
    mealPeriod: z.string().default('LUNCH'),
    paymentMode: z.enum(['CASH', 'UPI', 'WALLET', 'CARD']).default('CASH'),
    discount: z.coerce.number().nonnegative().default(0),
    remarks: z.string().optional(),
    idempotencyKey: z.string().optional(),
    items: z.array(z.object({ foodItemId: z.string().uuid(), quantity: z.coerce.number().int().positive() })).min(1),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    if (d.idempotencyKey) {
      const dup = await client.query(`SELECT * FROM canteen_orders WHERE school_id = $1 AND idempotency_key = $2 LIMIT 1`, [
        schoolId,
        d.idempotencyKey,
      ]);
      if (dup.rows.length > 0) return { alreadyProcessed: true, order: dup.rows[0] };
    }

    const memRes = await client.query(`SELECT * FROM canteen_members WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      d.memberId,
      schoolId,
    ]);
    if (memRes.rows.length === 0) throw Object.assign(new Error('Canteen member not found'), { status: 404 });
    const member = memRes.rows[0];

    const resolvedItems = [];
    const allergenWarnings = [];

    for (const it of d.items) {
      const fRes = await client.query(`SELECT * FROM canteen_food_items WHERE id = $1 AND school_id = $2`, [it.foodItemId, schoolId]);
      if (fRes.rows.length === 0) throw Object.assign(new Error('Food item not found'), { status: 404 });
      const food = fRes.rows[0];
      if (!food.is_available) throw Object.assign(new Error(`${food.name} is currently unavailable`), { status: 400 });

      const allergyCheck = validateAllergenConflict({
        studentAllergies: member.allergies || [],
        itemAllergens: food.allergens || [],
        allergenDataComplete: food.allergen_data_complete,
      });
      if (allergyCheck.status === 'CONFLICT') {
        throw Object.assign(new Error(`${food.name}: ${allergyCheck.message}`), { status: 400 });
      }
      if (allergyCheck.status === 'REVIEW_REQUIRED') allergenWarnings.push(`${food.name}: ${allergyCheck.message}`);

      resolvedItems.push({
        foodItemId: food.id,
        name: food.name,
        unitPrice: Number(food.selling_price),
        quantity: it.quantity,
      });
    }

    const { subtotalPaise, discountPaise, totalPaise } = calculateOrderTotalsPaise(resolvedItems, d.discount);

    if (d.paymentMode === 'WALLET') {
      const walletCheck = validateWalletDebit({ balancePaise: toPaise(member.wallet_balance), debitPaise: totalPaise });
      if (!walletCheck.allowed) throw Object.assign(new Error(walletCheck.reason), { status: 400 });

      await client.query(`UPDATE canteen_members SET wallet_balance = $1 WHERE id = $2`, [
        fromPaise(walletCheck.newBalancePaise),
        member.id,
      ]);
      await client.query(
        `INSERT INTO canteen_wallet_transactions (school_id, member_id, tx_type, amount, balance_after, reference_note, created_by)
         VALUES ($1,$2,'DEBIT',$3,$4,'Meal Order Payment',$5)`,
        [schoolId, member.id, fromPaise(totalPaise), fromPaise(walletCheck.newBalancePaise), req.user.id]
      );
    }

    const orderNumber = await generateCanteenNumber(client, schoolId, 'ORDER', 'ORD');
    const ordRes = await client.query(
      `INSERT INTO canteen_orders (
         school_id, order_number, member_id, meal_period, subtotal, discount, total_amount,
         payment_mode, payment_status, status, remarks, idempotency_key, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PAID','PLACED',$9,$10,$11) RETURNING *`,
      [
        schoolId,
        orderNumber,
        member.id,
        d.mealPeriod,
        fromPaise(subtotalPaise),
        fromPaise(discountPaise),
        fromPaise(totalPaise),
        d.paymentMode,
        d.remarks || null,
        d.idempotencyKey || null,
        req.user.id,
      ]
    );
    const order = ordRes.rows[0];

    for (const ri of resolvedItems) {
      await client.query(
        `INSERT INTO canteen_order_items (school_id, order_id, food_item_id, item_name_snapshot, unit_price, quantity, line_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [schoolId, order.id, ri.foodItemId, ri.name, ri.unitPrice, ri.quantity, fromPaise(toPaise(ri.unitPrice) * ri.quantity)]
      );
    }

    return { alreadyProcessed: false, order, allergenWarnings };
  });

  res.status(201).json(result);
});

router.patch('/orders/:id/status', requirePermission('canteen.kitchen.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const status = String(req.body.status || '').toUpperCase();
  if (!['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ message: 'Invalid order status' });
  }
  const r = await query(
    `UPDATE canteen_orders SET status = $1, updated_at = NOW() WHERE id = $2 AND school_id = $3 RETURNING *`,
    [status, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Order not found' });
  res.json({ order: r.rows[0] });
});

// ==================== QR MEAL VERIFICATION ====================

router.post('/qr/verify', requirePermission('canteen.meals.verify'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ qrToken: z.string().min(4), mealPeriod: z.string().default('LUNCH') });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const mRes = await client.query(
      `SELECT * FROM canteen_members WHERE school_id = $1 AND (qr_token = $2 OR member_number = $2)`,
      [schoolId, d.qrToken.trim()]
    );
    if (mRes.rows.length === 0) throw Object.assign(new Error('Invalid QR or Member ID for this school'), { status: 404 });
    const member = mRes.rows[0];
    if (member.qr_revoked || member.status !== 'ACTIVE') {
      throw Object.assign(new Error('Member QR is revoked or inactive'), { status: 403 });
    }

    const subRes = await client.query(
      `SELECT s.*, p.plan_name FROM canteen_subscriptions s
       JOIN canteen_meal_plans p ON p.id = s.plan_id
       WHERE s.school_id = $1 AND s.member_id = $2 AND s.status = 'ACTIVE'
         AND CURRENT_DATE BETWEEN s.start_date AND s.end_date
       LIMIT 1`,
      [schoolId, member.id]
    );
    if (subRes.rows.length === 0) {
      throw Object.assign(new Error('No active meal subscription found for today'), { status: 400 });
    }

    const dup = await client.query(
      `SELECT id FROM canteen_meal_consumptions WHERE school_id = $1 AND member_id = $2 AND meal_date = CURRENT_DATE AND meal_period = $3`,
      [schoolId, member.id, d.mealPeriod]
    );
    if (dup.rows.length > 0) {
      throw Object.assign(new Error(`Meal already collected today for ${d.mealPeriod}`), { status: 409 });
    }

    const cons = await client.query(
      `INSERT INTO canteen_meal_consumptions (school_id, member_id, subscription_id, meal_date, meal_period, verified_by)
       VALUES ($1,$2,$3,CURRENT_DATE,$4,$5) RETURNING *`,
      [schoolId, member.id, subRes.rows[0].id, d.mealPeriod, req.user.id]
    );
    return { member, subscription: subRes.rows[0], consumption: cons.rows[0] };
  });

  res.json(result);
});

// ==================== WASTAGE, FOOD SAFETY & REFUNDS ====================

router.get('/wastage', requirePermission('canteen.wastage.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_wastage_records WHERE school_id = $1 ORDER BY wastage_date DESC LIMIT 100`, [req.user.school_id]);
  res.json({ wastage: r.rows });
});

router.post('/wastage', requirePermission('canteen.wastage.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    category: z.string().default('UNSOLD_FOOD'),
    quantity: z.coerce.number().positive(),
    unit: z.string().default('KG'),
    estimatedCost: z.coerce.number().nonnegative().default(0),
    reason: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_wastage_records (school_id, category, quantity, unit, estimated_cost, reason, recorded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.user.school_id, d.category, d.quantity, d.unit, fromPaise(toPaise(d.estimatedCost)), d.reason || null, req.user.id]
  );
  res.status(201).json({ record: r.rows[0] });
});

router.get('/food-safety', requirePermission('canteen.food-safety.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM canteen_food_safety_checks WHERE school_id = $1 ORDER BY check_date DESC LIMIT 100`, [req.user.school_id]);
  res.json({ checks: r.rows });
});

router.post('/food-safety', requirePermission('canteen.food-safety.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    checkType: z.string().default('HYGIENE'),
    temperatureC: z.coerce.number().optional(),
    status: z.enum(['PASSED', 'FAILED', 'ACTION_REQUIRED']).default('PASSED'),
    notes: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO canteen_food_safety_checks (school_id, check_type, temperature_c, status, notes, checked_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.user.school_id, d.checkType, d.temperatureC ?? null, d.status, d.notes || null, req.user.id]
  );
  res.status(201).json({ check: r.rows[0] });
});

module.exports = router;

const express = require('express');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/menu', async (req, res) => {
  await ensureDatabaseReady();
  if (!req.user?.school_id) return res.status(403).json({ message: 'School tenant context is required' });
  const r = await query(
    `SELECT m.menu_date, m.meal_period, f.name, f.dietary_type, f.allergens, f.allergen_data_complete, mi.price, mi.is_sold_out
     FROM canteen_menus m
     JOIN canteen_menu_items mi ON mi.menu_id = m.id
     JOIN canteen_food_items f ON f.id = mi.food_item_id
     WHERE m.school_id = $1 AND m.menu_date >= CURRENT_DATE AND m.status = 'PUBLISHED'
     ORDER BY m.menu_date ASC, m.meal_period ASC`,
    [req.user.school_id]
  );
  res.json({ menuItems: r.rows });
});

router.get('/children/:studentId/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const studentId = req.params.studentId;
  if (!schoolId) return res.status(403).json({ message: 'School tenant context is required' });

  const roleSlug = String(req.user.role_slug || '').toLowerCase();
  if (roleSlug === 'parent') {
    const link = await query(
      `SELECT 1 FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE sg.student_id = $1 AND g.school_id = $2 AND g.user_id = $3 LIMIT 1`,
      [studentId, schoolId, req.user.id]
    );
    if (link.rows.length === 0) return res.status(403).json({ message: 'Not authorized for this student' });
  }

  const memRes = await query(`SELECT * FROM canteen_members WHERE school_id = $1 AND student_id = $2 LIMIT 1`, [schoolId, studentId]);
  if (memRes.rows.length === 0) return res.json({ member: null, orders: [], subscriptions: [], consumptions: [] });

  const member = memRes.rows[0];
  const [ordersRes, subsRes, consRes] = await Promise.all([
    query(`SELECT * FROM canteen_orders WHERE school_id = $1 AND member_id = $2 ORDER BY created_at DESC LIMIT 30`, [schoolId, member.id]),
    query(
      `SELECT s.*, p.plan_name FROM canteen_subscriptions s JOIN canteen_meal_plans p ON p.id = s.plan_id
       WHERE s.school_id = $1 AND s.member_id = $2 ORDER BY s.created_at DESC`,
      [schoolId, member.id]
    ),
    query(`SELECT * FROM canteen_meal_consumptions WHERE school_id = $1 AND member_id = $2 ORDER BY collected_at DESC LIMIT 30`, [schoolId, member.id]),
  ]);

  return res.json({ member, orders: ordersRes.rows, subscriptions: subsRes.rows, consumptions: consRes.rows });
});

module.exports = router;

const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

router.get('/', requirePermission('employee.tasks.assign'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT t.*, d.name AS department_name,
            COALESCE(
              (SELECT json_agg(json_build_object('userId', u.id, 'fullName', u.full_name))
               FROM employee_task_assignments a
               JOIN users u ON u.id = a.employee_user_id
               WHERE a.task_id = t.id),
              '[]'::json
            ) AS assignees
     FROM employee_tasks t
     LEFT JOIN departments d ON d.id = t.department_id
     WHERE t.school_id = $1
     ORDER BY t.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ tasks: rows });
});

router.post('/', requirePermission('employee.tasks.assign'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      title: z.string().trim().min(2).max(180),
      description: z.string().optional().nullable(),
      departmentId: z.string().uuid().optional().nullable(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
      dueDate: z.string().optional().nullable(),
      assigneeUserIds: z.array(z.string().uuid()).default([]),
    })
    .parse(req.body);

  const task = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO employee_tasks (
         school_id, title, description, department_id, priority, due_date, status, created_by, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6::date,'PENDING',$7,$8) RETURNING *`,
      [
        req.user.school_id,
        data.title,
        data.description || null,
        data.departmentId || null,
        data.priority,
        data.dueDate || null,
        req.user.id,
        req.user.full_name || 'Manager',
      ]
    );
    const t = ins.rows[0];

    let targetUserIds = [...data.assigneeUserIds];
    if (targetUserIds.length === 0 && data.departmentId) {
      const deptMembers = await client.query(
        `SELECT user_id FROM employees WHERE school_id = $1 AND department_id = $2 AND user_id IS NOT NULL`,
        [req.user.school_id, data.departmentId]
      );
      targetUserIds = deptMembers.rows.map((r) => r.user_id);
    }

    for (const uid of targetUserIds) {
      await client.query(
        `INSERT INTO employee_task_assignments (school_id, task_id, employee_user_id, assigned_by)
         VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [req.user.school_id, t.id, uid, req.user.id]
      );
    }

    await client.query(
      `INSERT INTO employee_task_history (school_id, task_id, action, notes, actor_id, actor_name)
       VALUES ($1,$2,'CREATED',$3,$4,$5)`,
      [
        req.user.school_id,
        t.id,
        `Assigned to ${targetUserIds.length} employee(s)`,
        req.user.id,
        req.user.full_name || 'Manager',
      ]
    );
    return t;
  });

  return res.status(201).json({ task });
});

router.post('/:taskId/assign', requirePermission('employee.tasks.assign'), async (req, res) => {
  await ensureDatabaseReady();
  const { assigneeUserIds } = z.object({ assigneeUserIds: z.array(z.string().uuid()).min(1) }).parse(req.body);

  await withTransaction(async (client) => {
    for (const uid of assigneeUserIds) {
      await client.query(
        `INSERT INTO employee_task_assignments (school_id, task_id, employee_user_id, assigned_by)
         VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [req.user.school_id, req.params.taskId, uid, req.user.id]
      );
    }
    await client.query(
      `INSERT INTO employee_task_history (school_id, task_id, action, notes, actor_id, actor_name)
       VALUES ($1,$2,'REASSIGNED',$3,$4,$5)`,
      [
        req.user.school_id,
        req.params.taskId,
        `Assigned ${assigneeUserIds.length} employee(s)`,
        req.user.id,
        req.user.full_name || 'Manager',
      ]
    );
  });

  return res.json({ assigned: true });
});

module.exports = router;

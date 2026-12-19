const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');
const { calculateSlaDueDates, generateComplaintNumber } = require('../utils/complaintsEngine');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  await ensureDatabaseReady();
  if (!req.user?.school_id) return res.status(403).json({ message: 'School tenant context is required' });
  const r = await query(
    `SELECT id, reference_number, title, priority, status, is_confidential, created_at, updated_at
     FROM complaint_cases
     WHERE school_id = $1 AND reporter_user_id = $2
     ORDER BY created_at DESC LIMIT 100`,
    [req.user.school_id, req.user.id]
  );
  res.json({ complaints: r.rows });
});

router.post('/', async (req, res) => {
  await ensureDatabaseReady();
  if (!req.user?.school_id) return res.status(403).json({ message: 'School tenant context is required' });
  const schema = z.object({
    title: z.string().min(3).max(255),
    description: z.string().min(5),
    studentId: z.string().uuid().optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
  });
  const d = schema.parse(req.body);

  if (d.studentId && String(req.user.role_slug || '').toLowerCase() === 'parent') {
    const link = await query(
      `SELECT 1 FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE sg.student_id = $1 AND g.school_id = $2 AND g.user_id = $3 LIMIT 1`,
      [d.studentId, req.user.school_id, req.user.id]
    );
    if (link.rows.length === 0) return res.status(403).json({ message: 'Not authorized for this student' });
  }

  const complaint = await withTransaction(async (client) => {
    const refNo = await generateComplaintNumber(client, req.user.school_id);
    const { slaAckDueAt, slaResolveDueAt } = calculateSlaDueDates({ ackHours: 24, resolveHours: 168 });
    const ins = await client.query(
      `INSERT INTO complaint_cases (
         school_id, reference_number, title, description, priority, status,
         student_id, reporter_user_id, reporter_name, sla_ack_due_at, sla_resolve_due_at
       ) VALUES ($1,$2,$3,$4,$5,'SUBMITTED',$6,$7,$8,$9,$10) RETURNING *`,
      [
        req.user.school_id,
        refNo,
        d.title.trim(),
        d.description.trim(),
        d.priority,
        d.studentId || null,
        req.user.id,
        req.user.full_name || 'Parent',
        slaAckDueAt,
        slaResolveDueAt,
      ]
    );
    return ins.rows[0];
  });

  res.status(201).json({ complaint });
});

module.exports = router;

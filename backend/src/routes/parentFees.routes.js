const express = require('express');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Secure guardian-only read endpoint: verifies guardian-student link in same school
router.get('/children/:studentId/summary', async (req, res) => {
  await ensureDatabaseReady();
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }

  const linkRes = await query(
    `SELECT 1 FROM student_guardians sg
     JOIN guardians g ON g.id = sg.guardian_id
     WHERE sg.school_id = $1 AND sg.student_id = $2 AND sg.status = 'ACTIVE'
       AND (g.user_id = $3 OR g.mobile = $4)`,
    [req.user.school_id, req.params.studentId, req.user.id, req.user.phone || '']
  );

  if (linkRes.rows.length === 0) {
    return res.status(403).json({ message: 'Not authorized to view this student fee summary' });
  }

  const [invRes, payRes] = await Promise.all([
    query(
      `SELECT id, invoice_number, due_date, total_amount, paid_amount, balance_amount, status
       FROM fee_invoices WHERE school_id = $1 AND student_id = $2 ORDER BY due_date DESC`,
      [req.user.school_id, req.params.studentId]
    ),
    query(
      `SELECT id, receipt_number, amount, payment_mode, status, paid_at
       FROM fee_payment_transactions WHERE school_id = $1 AND student_id = $2 ORDER BY paid_at DESC`,
      [req.user.school_id, req.params.studentId]
    ),
  ]);

  return res.json({ invoices: invRes.rows, payments: payRes.rows });
});

module.exports = router;

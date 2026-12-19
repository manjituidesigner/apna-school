const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  allocatePaymentToInvoices,
  fromPaise,
  generateFeeNumber,
  toPaise,
} = require('../utils/feesEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('fees.dashboard.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [invRes, payRes, concRes, refRes, recentPayRes, modeRes] = await Promise.all([
    query(
      `SELECT
         COALESCE(SUM(total_amount), 0)::numeric(12,2) AS total_billed,
         COALESCE(SUM(balance_amount), 0)::numeric(12,2) AS total_outstanding,
         COALESCE(SUM(balance_amount) FILTER (WHERE due_date < CURRENT_DATE AND status IN ('ISSUED','PARTIALLY_PAID','OVERDUE')), 0)::numeric(12,2) AS overdue_amount
       FROM fee_invoices
       WHERE school_id = $1 AND status NOT IN ('CANCELLED','DRAFT')`,
      [schoolId]
    ),
    query(
      `SELECT
         COALESCE(SUM(amount), 0)::numeric(12,2) AS total_collected,
         COALESCE(SUM(amount) FILTER (WHERE paid_at::date = CURRENT_DATE), 0)::numeric(12,2) AS today_collection,
         COALESCE(SUM(amount) FILTER (WHERE DATE_TRUNC('month', paid_at) = DATE_TRUNC('month', CURRENT_DATE)), 0)::numeric(12,2) AS month_collection
       FROM fee_payment_transactions
       WHERE school_id = $1 AND status = 'SUCCESS'`,
      [schoolId]
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS total_concessions
       FROM student_fee_concessions WHERE school_id = $1 AND status = 'APPROVED'`,
      [schoolId]
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS total_refunds
       FROM fee_refunds WHERE school_id = $1 AND status IN ('APPROVED','PROCESSED')`,
      [schoolId]
    ),
    query(
      `SELECT p.*, s.full_name AS student_name, s.admission_no
       FROM fee_payment_transactions p
       JOIN students s ON s.id = p.student_id
       WHERE p.school_id = $1
       ORDER BY p.paid_at DESC LIMIT 6`,
      [schoolId]
    ),
    query(
      `SELECT payment_mode, COALESCE(SUM(amount), 0)::numeric(12,2) AS total, COUNT(*)::int AS count
       FROM fee_payment_transactions
       WHERE school_id = $1 AND status = 'SUCCESS'
       GROUP BY payment_mode`,
      [schoolId]
    ),
  ]);

  const inv = invRes.rows[0] || {};
  const pay = payRes.rows[0] || {};
  return res.json({
    stats: {
      totalBilled: Number(inv.total_billed || 0),
      totalCollected: Number(pay.total_collected || 0),
      totalOutstanding: Number(inv.total_outstanding || 0),
      overdueAmount: Number(inv.overdue_amount || 0),
      todayCollection: Number(pay.today_collection || 0),
      monthCollection: Number(pay.month_collection || 0),
      totalConcessions: Number(concRes.rows[0]?.total_concessions || 0),
      totalRefunds: Number(refRes.rows[0]?.total_refunds || 0),
    },
    recentPayments: recentPayRes.rows,
    modeDistribution: modeRes.rows,
  });
});

// ==================== FEE HEADS ====================

router.get('/heads', requirePermission('fees.heads.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(`SELECT * FROM fee_heads WHERE school_id = $1 ORDER BY name ASC`, [
    req.user.school_id,
  ]);
  return res.json({ heads: rows });
});

router.post('/heads', requirePermission('fees.heads.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(40),
      description: z.string().optional().nullable(),
      category: z.string().default('ACADEMIC'),
      isMandatory: z.boolean().default(true),
      isRecurring: z.boolean().default(true),
      isRefundable: z.boolean().default(false),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO fee_heads (
       school_id, name, code, description, category, is_mandatory, is_recurring, is_refundable
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      req.user.school_id,
      data.name,
      data.code.toUpperCase(),
      data.description || null,
      data.category,
      data.isMandatory,
      data.isRecurring,
      data.isRefundable,
    ]
  );
  return res.status(201).json({ head: rows[0] });
});

// ==================== FEE STRUCTURES ====================

router.get('/structures', requirePermission('fees.structures.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT fs.*, s.name AS session_name, c.name AS class_name,
            COALESCE((SELECT SUM(fsi.amount) FROM fee_structure_items fsi WHERE fsi.structure_id = fs.id), 0)::numeric(12,2) AS total_amount
     FROM fee_structures fs
     JOIN academic_sessions s ON s.id = fs.academic_session_id
     LEFT JOIN classes c ON c.id = fs.class_id
     WHERE fs.school_id = $1
     ORDER BY fs.created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ structures: rows });
});

router.post('/structures', requirePermission('fees.structures.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      name: z.string().trim().min(2).max(160),
      academicSessionId: z.string().uuid(),
      classId: z.string().uuid().optional().nullable(),
      frequency: z.enum(['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL']).default('ANNUAL'),
      installmentCount: z.number().int().min(1).max(12).default(1),
      dueDay: z.number().int().min(1).max(28).default(10),
      items: z.array(z.object({ feeHeadId: z.string().uuid(), amount: z.number().min(0) })).min(1),
    })
    .parse(req.body);

  const structure = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO fee_structures (school_id, academic_session_id, class_id, name, frequency, installment_count, due_day)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        req.user.school_id,
        data.academicSessionId,
        data.classId || null,
        data.name,
        data.frequency,
        data.installmentCount,
        data.dueDay,
      ]
    );
    const st = ins.rows[0];
    for (const it of data.items) {
      await client.query(
        `INSERT INTO fee_structure_items (structure_id, fee_head_id, amount) VALUES ($1,$2,$3)`,
        [st.id, it.feeHeadId, it.amount]
      );
    }
    return st;
  });

  return res.status(201).json({ structure });
});

// ==================== ASSIGNMENTS & STUDENT LEDGER ====================

router.post('/assignments/bulk', requirePermission('fees.assignments.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      feeStructureId: z.string().uuid(),
      classId: z.string().uuid(),
      generateInvoice: z.boolean().default(true),
      dueDate: z.string().min(8),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const result = await withTransaction(async (client) => {
    const stRes = await client.query(
      `SELECT fs.*, COALESCE((SELECT SUM(amount) FROM fee_structure_items WHERE structure_id = fs.id), 0) AS total_amount
       FROM fee_structures fs WHERE fs.id = $1 AND fs.school_id = $2`,
      [data.feeStructureId, schoolId]
    );
    if (stRes.rows.length === 0) throw Object.assign(new Error('Fee structure not found'), { status: 404 });
    const fs = stRes.rows[0];
    const gross = Number(fs.total_amount || 0);

    const studentsRes = await client.query(
      `SELECT id FROM students WHERE school_id = $1 AND class_id = $2 AND status = 'ACTIVE'`,
      [schoolId, data.classId]
    );

    let assignedCount = 0;
    for (const stu of studentsRes.rows) {
      const aIns = await client.query(
        `INSERT INTO student_fee_assignments (
           school_id, student_id, academic_session_id, fee_structure_id, class_id, gross_amount, net_payable, assigned_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$6,$7)
         ON CONFLICT (school_id, student_id, academic_session_id, fee_structure_id) DO NOTHING
         RETURNING id`,
        [schoolId, stu.id, fs.academic_session_id, fs.id, data.classId, gross, req.user.id]
      );
      if (aIns.rows.length === 0) continue;
      assignedCount++;

      if (data.generateInvoice && gross > 0) {
        const invNo = await generateFeeNumber(client, schoolId, 'INVOICE', 'INV');
        const invIns = await client.query(
          `INSERT INTO fee_invoices (
             school_id, student_id, academic_session_id, assignment_id, invoice_number,
             due_date, subtotal, total_amount, balance_amount, status, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$7,$7,'ISSUED',$8) RETURNING id`,
          [schoolId, stu.id, fs.academic_session_id, aIns.rows[0].id, invNo, data.dueDate, gross, req.user.id]
        );
        await client.query(
          `INSERT INTO fee_invoice_items (invoice_id, description, amount) VALUES ($1,$2,$3)`,
          [invIns.rows[0].id, fs.name, gross]
        );
        await client.query(
          `INSERT INTO student_fee_ledger (school_id, student_id, txn_type, reference_no, description, debit, balance_after, created_by_name)
           VALUES ($1,$2,'INVOICE_GENERATED',$3,$4,$5,$5,$6)`,
          [schoolId, stu.id, invNo, `Fee billed: ${fs.name}`, gross, req.user.full_name || 'Accountant']
        );
      }
    }

    return { assignedCount };
  });

  return res.status(201).json(result);
});

router.get('/students/:studentId/summary', requirePermission('fees.assignments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const studentId = req.params.studentId;

  const [invRes, payRes, ledgerRes] = await Promise.all([
    query(`SELECT * FROM fee_invoices WHERE school_id = $1 AND student_id = $2 ORDER BY created_at DESC`, [
      schoolId,
      studentId,
    ]),
    query(
      `SELECT * FROM fee_payment_transactions WHERE school_id = $1 AND student_id = $2 ORDER BY paid_at DESC`,
      [schoolId, studentId]
    ),
    query(`SELECT * FROM student_fee_ledger WHERE school_id = $1 AND student_id = $2 ORDER BY created_at DESC LIMIT 30`, [
      schoolId,
      studentId,
    ]),
  ]);

  return res.json({
    invoices: invRes.rows,
    payments: payRes.rows,
    ledger: ledgerRes.rows,
  });
});

// ==================== INVOICES & PAYMENTS (WITH ATOMIC ALLOCATION) ====================

router.get('/invoices', requirePermission('fees.invoices.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { status, studentId } = req.query;
  const params = [req.user.school_id];
  const where = ['fi.school_id = $1'];
  if (status && status !== 'ALL') {
    params.push(String(status));
    where.push(`fi.status = $${params.length}`);
  }
  if (studentId) {
    params.push(String(studentId));
    where.push(`fi.student_id = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT fi.*, s.full_name AS student_name, s.admission_no, s.class_name
     FROM fee_invoices fi
     JOIN students s ON s.id = fi.student_id
     WHERE ${where.join(' AND ')}
     ORDER BY fi.created_at DESC LIMIT 60`,
    params
  );
  return res.json({ invoices: rows });
});

router.post('/payments', requirePermission('fees.payments.collect'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      studentId: z.string().uuid(),
      invoiceId: z.string().uuid().optional().nullable(),
      amount: z.number().positive(),
      paymentMode: z
        .enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING', 'ONLINE_GATEWAY'])
        .default('CASH'),
      referenceNo: z.string().optional().nullable(),
      remarks: z.string().optional().nullable(),
      idempotencyKey: z.string().max(120).optional().nullable(),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const payment = await withTransaction(async (client) => {
    if (data.idempotencyKey) {
      const dup = await client.query(
        `SELECT * FROM fee_payment_transactions WHERE school_id = $1 AND idempotency_key = $2`,
        [schoolId, data.idempotencyKey]
      );
      if (dup.rows.length > 0) return { alreadyProcessed: true, payment: dup.rows[0] };
    }

    const receiptNo = await generateFeeNumber(client, schoolId, 'RECEIPT', 'RCPT');

    // Find open cashier session if CASH
    let cashierSessionId = null;
    if (data.paymentMode === 'CASH') {
      const csRes = await client.query(
        `SELECT id FROM cashier_sessions WHERE school_id = $1 AND cashier_user_id = $2 AND status = 'OPEN' LIMIT 1`,
        [schoolId, req.user.id]
      );
      cashierSessionId = csRes.rows[0]?.id || null;
    }

    // Fetch target open invoices
    const invRes = data.invoiceId
      ? await client.query(
          `SELECT * FROM fee_invoices WHERE id = $1 AND school_id = $2 AND student_id = $3 FOR UPDATE`,
          [data.invoiceId, schoolId, data.studentId]
        )
      : await client.query(
          `SELECT * FROM fee_invoices
           WHERE school_id = $1 AND student_id = $2 AND status IN ('ISSUED','PARTIALLY_PAID','OVERDUE')
           ORDER BY due_date ASC FOR UPDATE`,
          [schoolId, data.studentId]
        );

    const paymentPaise = toPaise(data.amount);
    const allocPlan = allocatePaymentToInvoices(paymentPaise, invRes.rows);

    const payIns = await client.query(
      `INSERT INTO fee_payment_transactions (
         school_id, student_id, cashier_session_id, receipt_number, idempotency_key,
         amount, unallocated_credit, payment_mode, reference_no, status, remarks,
         collected_by, collected_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SUCCESS',$10,$11,$12) RETURNING *`,
      [
        schoolId,
        data.studentId,
        cashierSessionId,
        receiptNo,
        data.idempotencyKey || null,
        fromPaise(paymentPaise),
        fromPaise(allocPlan.unallocatedCreditPaise),
        data.paymentMode,
        data.referenceNo || null,
        data.remarks || null,
        req.user.id,
        req.user.full_name || 'Cashier',
      ]
    );
    const payRow = payIns.rows[0];

    for (const a of allocPlan.allocations) {
      await client.query(
        `INSERT INTO fee_payment_allocations (school_id, payment_id, invoice_id, allocated_amount)
         VALUES ($1,$2,$3,$4)`,
        [schoolId, payRow.id, a.invoiceId, fromPaise(a.allocatedPaise)]
      );
      await client.query(
        `UPDATE fee_invoices
         SET paid_amount = $1, balance_amount = $2, status = $3, updated_at = NOW()
         WHERE id = $4`,
        [fromPaise(a.newPaidPaise), fromPaise(a.newBalancePaise), a.newStatus, a.invoiceId]
      );
    }

    if (cashierSessionId) {
      await client.query(
        `UPDATE cashier_sessions
         SET cash_collected = cash_collected + $1, expected_cash = expected_cash + $1
         WHERE id = $2`,
        [fromPaise(paymentPaise), cashierSessionId]
      );
    }

    await client.query(
      `INSERT INTO student_fee_ledger (school_id, student_id, txn_type, reference_no, description, credit, created_by_name)
       VALUES ($1,$2,'PAYMENT_RECEIVED',$3,$4,$5,$6)`,
      [
        schoolId,
        data.studentId,
        receiptNo,
        `Payment via ${data.paymentMode}`,
        fromPaise(paymentPaise),
        req.user.full_name || 'Cashier',
      ]
    );

    // Sync to legacy fee_payments table so Dashboard overview KPIs stay live
    await client.query(
      `INSERT INTO fee_payments (school_id, student_id, title, amount, status, paid_at)
       VALUES ($1,$2,$3,$4,'PAID',NOW())`,
      [schoolId, data.studentId, `Receipt ${receiptNo}`, fromPaise(paymentPaise)]
    );

    return { alreadyProcessed: false, payment: payRow, allocations: allocPlan.allocations };
  });

  return res.status(201).json(payment);
});

router.get('/payments', requirePermission('fees.payments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT p.*, s.full_name AS student_name, s.admission_no, s.class_name
     FROM fee_payment_transactions p
     JOIN students s ON s.id = p.student_id
     WHERE p.school_id = $1 ORDER BY p.paid_at DESC LIMIT 60`,
    [req.user.school_id]
  );
  return res.json({ payments: rows });
});

// ==================== CONCESSIONS, REFUNDS & CASHIER ====================

router.get('/concessions', requirePermission('fees.discounts.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT c.*, s.full_name AS student_name, s.admission_no
     FROM student_fee_concessions c
     JOIN students s ON s.id = c.student_id
     WHERE c.school_id = $1 ORDER BY c.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ concessions: rows });
});

router.post('/concessions', requirePermission('fees.concessions.request'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      studentId: z.string().uuid(),
      amount: z.number().positive(),
      reason: z.string().trim().min(3),
    })
    .parse(req.body);
  const { rows } = await query(
    `INSERT INTO student_fee_concessions (school_id, student_id, amount, reason, status, requested_by)
     VALUES ($1,$2,$3,$4,'PENDING',$5) RETURNING *`,
    [req.user.school_id, data.studentId, data.amount, data.reason, req.user.id]
  );
  return res.status(201).json({ concession: rows[0] });
});

router.post('/concessions/:id/approve', requirePermission('fees.concessions.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE student_fee_concessions SET status = 'APPROVED', approved_by = $1, decided_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [req.user.id, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Concession not found' });
  return res.json({ concession: rows[0] });
});

router.get('/refunds', requirePermission('fees.payments.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT r.*, s.full_name AS student_name, p.receipt_number
     FROM fee_refunds r
     JOIN students s ON s.id = r.student_id
     JOIN fee_payment_transactions p ON p.id = r.payment_id
     WHERE r.school_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ refunds: rows });
});

router.post('/refunds', requirePermission('fees.refunds.request'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      paymentId: z.string().uuid(),
      amount: z.number().positive(),
      reason: z.string().trim().min(3),
      notes: z.string().optional().nullable(),
    })
    .parse(req.body);

  const pRes = await query(`SELECT * FROM fee_payment_transactions WHERE id = $1 AND school_id = $2`, [
    data.paymentId,
    req.user.school_id,
  ]);
  if (pRes.rows.length === 0) return res.status(404).json({ message: 'Original payment not found' });
  if (toPaise(data.amount) > toPaise(pRes.rows[0].amount)) {
    return res.status(400).json({ message: 'Refund amount cannot exceed original payment amount' });
  }

  const { rows } = await query(
    `INSERT INTO fee_refunds (school_id, payment_id, student_id, amount, reason, notes, status, requested_by)
     VALUES ($1,$2,$3,$4,$5,$6,'PENDING',$7) RETURNING *`,
    [req.user.school_id, data.paymentId, pRes.rows[0].student_id, data.amount, data.reason, data.notes || null, req.user.id]
  );
  return res.status(201).json({ refund: rows[0] });
});

router.post('/refunds/:id/approve', requirePermission('fees.refunds.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await withTransaction(async (client) => {
    const rRes = await client.query(
      `SELECT * FROM fee_refunds WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [req.params.id, req.user.school_id]
    );
    if (rRes.rows.length === 0) return null;
    const ref = rRes.rows[0];
    if (ref.status === 'PROCESSED') return ref;

    const { rows } = await client.query(
      `UPDATE fee_refunds SET status = 'PROCESSED', approved_by = $1, processed_at = NOW()
       WHERE id = $2 RETURNING *`,
      [req.user.id, ref.id]
    );
    await client.query(`UPDATE fee_payment_transactions SET status = 'REFUNDED' WHERE id = $1`, [
      ref.payment_id,
    ]);
    await client.query(
      `INSERT INTO student_fee_ledger (school_id, student_id, txn_type, description, debit, created_by_name)
       VALUES ($1,$2,'REFUND_PROCESSED',$3,$4,$5)`,
      [req.user.school_id, ref.student_id, `Refund: ${ref.reason}`, ref.amount, req.user.full_name || 'Approver']
    );
    return rows[0];
  });
  if (!updated) return res.status(404).json({ message: 'Refund request not found' });
  return res.json({ refund: updated });
});

router.get('/cashier/current', requirePermission('fees.cashier.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const [openRes, historyRes] = await Promise.all([
    query(
      `SELECT * FROM cashier_sessions WHERE school_id = $1 AND cashier_user_id = $2 AND status = 'OPEN' LIMIT 1`,
      [req.user.school_id, req.user.id]
    ),
    query(
      `SELECT * FROM cashier_sessions WHERE school_id = $1 ORDER BY opened_at DESC LIMIT 10`,
      [req.user.school_id]
    ),
  ]);
  return res.json({ activeSession: openRes.rows[0] || null, recentSessions: historyRes.rows });
});

router.post('/cashier/open', requirePermission('fees.cashier.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { openingCash = 0 } = z.object({ openingCash: z.number().min(0).default(0) }).parse(req.body || {});
  const { rows } = await query(
    `INSERT INTO cashier_sessions (school_id, cashier_user_id, cashier_name, opening_cash, expected_cash, status)
     VALUES ($1,$2,$3,$4,$4,'OPEN') RETURNING *`,
    [req.user.school_id, req.user.id, req.user.full_name || 'Cashier', openingCash]
  );
  return res.status(201).json({ session: rows[0] });
});

router.post('/cashier/close', requirePermission('fees.cashier.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { sessionId, actualCash } = z
    .object({ sessionId: z.string().uuid(), actualCash: z.number().min(0) })
    .parse(req.body);

  const curRes = await query(
    `SELECT * FROM cashier_sessions WHERE id = $1 AND school_id = $2 AND status = 'OPEN'`,
    [sessionId, req.user.school_id]
  );
  if (curRes.rows.length === 0) return res.status(404).json({ message: 'Open cashier session not found' });
  const expected = toPaise(curRes.rows[0].expected_cash);
  const actual = toPaise(actualCash);
  const diff = fromPaise(actual - expected);

  const { rows } = await query(
    `UPDATE cashier_sessions SET actual_cash = $1, difference = $2, status = 'CLOSED', closed_at = NOW()
     WHERE id = $3 RETURNING *`,
    [actualCash, diff, sessionId]
  );
  return res.json({ session: rows[0] });
});

module.exports = router;

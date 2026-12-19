const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  calculateLeaveDays,
  calculateMonthlyPayrollPaise,
  canApproveLeave,
  canTransitionPayroll,
  fromPaise,
  hasOverlappingLeave,
  maskBankAccount,
  toPaise,
} = require('../utils/hrEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('hr.dashboard.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [empRes, attRes, leaveRes, payrollRes, loanRes, deptRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_employees,
         COUNT(*) FILTER (WHERE employment_status = 'ACTIVE')::int AS active_employees,
         COUNT(*) FILTER (WHERE employment_status = 'PROBATION')::int AS probation_employees
       FROM employees WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'PRESENT' AND attendance_date = CURRENT_DATE)::int AS present_today,
         COUNT(*) FILTER (WHERE status = 'ABSENT' AND attendance_date = CURRENT_DATE)::int AS absent_today,
         COUNT(*) FILTER (WHERE status = 'ON_LEAVE' AND attendance_date = CURRENT_DATE)::int AS on_leave_today
       FROM hr_employee_attendance WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_leaves FROM hr_leave_applications WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT period_month, status, total_net
       FROM hr_payroll_runs WHERE school_id = $1 ORDER BY period_month DESC LIMIT 1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_loans,
              COALESCE(SUM(outstanding_balance) FILTER (WHERE status = 'ACTIVE'), 0)::numeric(12,2) AS outstanding_loans
       FROM hr_loans_advances WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COALESCE(d.name, 'Unassigned') AS department, COUNT(e.id)::int AS count
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.school_id = $1
       GROUP BY COALESCE(d.name, 'Unassigned') ORDER BY count DESC LIMIT 8`,
      [schoolId]
    ),
  ]);

  const latestPayroll = payrollRes.rows[0] || null;
  res.json({
    stats: {
      totalEmployees: empRes.rows[0]?.total_employees || 0,
      activeEmployees: empRes.rows[0]?.active_employees || 0,
      probationEmployees: empRes.rows[0]?.probation_employees || 0,
      presentToday: attRes.rows[0]?.present_today || 0,
      absentToday: attRes.rows[0]?.absent_today || 0,
      onLeaveToday: attRes.rows[0]?.on_leave_today || 0,
      pendingLeaves: leaveRes.rows[0]?.pending_leaves || 0,
      latestPayrollPeriod: latestPayroll?.period_month || 'N/A',
      latestPayrollStatus: latestPayroll?.status || 'NOT_RUN',
      monthlyPayrollAmount: Number(latestPayroll?.total_net || 0),
      activeLoans: loanRes.rows[0]?.active_loans || 0,
      outstandingLoans: Number(loanRes.rows[0]?.outstanding_loans || 0),
    },
    departmentDistribution: deptRes.rows,
  });
});

// ==================== EMPLOYEE HR PROFILES ====================

router.get('/employees', requirePermission('hr.employees.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.employment_type, e.employment_status, e.joining_date,
            d.name AS department_name, des.name AS designation_name,
            ext.bank_name, ext.bank_account_masked, ext.work_location, ext.notice_period_days,
            ss.name AS salary_structure_name
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN hr_employee_extensions ext ON ext.employee_id = e.id
     LEFT JOIN hr_employee_salary_assignments sa ON sa.employee_id = e.id AND sa.is_active = TRUE
     LEFT JOIN hr_salary_structures ss ON ss.id = sa.salary_structure_id
     WHERE e.school_id = $1
     ORDER BY e.first_name ASC LIMIT 300`,
    [req.user.school_id]
  );
  res.json({ employees: r.rows });
});

router.patch('/employees/:id/profile', requirePermission('hr.employees.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    bankName: z.string().optional(),
    bankAccountNumber: z.string().optional(),
    bankIfsc: z.string().optional(),
    panNumber: z.string().optional(),
    uanNumber: z.string().optional(),
    esiNumber: z.string().optional(),
    noticePeriodDays: z.coerce.number().int().min(0).max(180).default(30),
    workLocation: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const masked = d.bankAccountNumber ? maskBankAccount(d.bankAccountNumber) : null;

  const r = await query(
    `INSERT INTO hr_employee_extensions (
       school_id, employee_id, bank_name, bank_account_masked, bank_ifsc, pan_number, uan_number, esi_number, notice_period_days, work_location, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
     ON CONFLICT (employee_id) DO UPDATE SET
       bank_name = COALESCE(EXCLUDED.bank_name, hr_employee_extensions.bank_name),
       bank_account_masked = COALESCE(EXCLUDED.bank_account_masked, hr_employee_extensions.bank_account_masked),
       bank_ifsc = COALESCE(EXCLUDED.bank_ifsc, hr_employee_extensions.bank_ifsc),
       pan_number = COALESCE(EXCLUDED.pan_number, hr_employee_extensions.pan_number),
       uan_number = COALESCE(EXCLUDED.uan_number, hr_employee_extensions.uan_number),
       esi_number = COALESCE(EXCLUDED.esi_number, hr_employee_extensions.esi_number),
       notice_period_days = EXCLUDED.notice_period_days,
       work_location = COALESCE(EXCLUDED.work_location, hr_employee_extensions.work_location),
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      d.bankName || null,
      masked,
      d.bankIfsc || null,
      d.panNumber || null,
      d.uanNumber || null,
      d.esiNumber || null,
      d.noticePeriodDays,
      d.workLocation || null,
    ]
  );
  res.json({ extension: r.rows[0] });
});

// ==================== STAFF ATTENDANCE ====================

router.get('/attendance', requirePermission('hr.attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  const date = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const r = await query(
    `SELECT a.*, e.first_name, e.last_name, e.employee_code
     FROM hr_employee_attendance a
     JOIN employees e ON e.id = a.employee_id
     WHERE a.school_id = $1 AND a.attendance_date = $2
     ORDER BY e.first_name ASC`,
    [req.user.school_id, date]
  );
  res.json({ attendance: r.rows });
});

router.post('/attendance', requirePermission('hr.attendance.mark'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    employeeId: z.string().uuid(),
    attendanceDate: z.string().default(new Date().toISOString().slice(0, 10)),
    status: z.enum(['PRESENT', 'ABSENT', 'HALF_DAY', 'LATE', 'ON_LEAVE', 'ON_DUTY', 'WFH']),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO hr_employee_attendance (school_id, employee_id, attendance_date, status, check_in_at, marked_by)
     VALUES ($1,$2,$3,$4,NOW(),$5)
     ON CONFLICT (school_id, employee_id, attendance_date) DO UPDATE SET
       status = EXCLUDED.status, marked_by = EXCLUDED.marked_by
     RETURNING *`,
    [req.user.school_id, d.employeeId, d.attendanceDate, d.status, req.user.id]
  );
  res.status(201).json({ record: r.rows[0] });
});

// ==================== LEAVE MANAGEMENT ====================

router.get('/leave/types', requirePermission('hr.leave.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM hr_leave_types WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ leaveTypes: r.rows });
});

router.post('/leave/types', requirePermission('hr.leave.policy.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    code: z.string().min(1).max(30),
    name: z.string().min(2).max(120),
    isPaid: z.boolean().default(true),
    annualEntitlement: z.coerce.number().nonnegative().default(12),
    allowHalfDay: z.boolean().default(true),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO hr_leave_types (school_id, code, name, is_paid, annual_entitlement, allow_half_day)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (school_id, code) DO UPDATE SET name = EXCLUDED.name, is_paid = EXCLUDED.is_paid, annual_entitlement = EXCLUDED.annual_entitlement
     RETURNING *`,
    [req.user.school_id, d.code.trim().toUpperCase(), d.name.trim(), d.isPaid, d.annualEntitlement, d.allowHalfDay]
  );
  res.status(201).json({ leaveType: r.rows[0] });
});

router.get('/leave/applications', requirePermission('hr.leave.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT la.*, e.first_name, e.last_name, e.employee_code, lt.name AS leave_type_name, lt.is_paid
     FROM hr_leave_applications la
     JOIN employees e ON e.id = la.employee_id
     JOIN hr_leave_types lt ON lt.id = la.leave_type_id
     WHERE la.school_id = $1
     ORDER BY la.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ applications: r.rows });
});

router.post('/leave/applications', requirePermission('hr.leave.apply'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    employeeId: z.string().uuid(),
    leaveTypeId: z.string().uuid(),
    startDate: z.string().min(8),
    endDate: z.string().min(8),
    isHalfDay: z.boolean().default(false),
    reason: z.string().min(3),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const existing = await query(`SELECT start_date, end_date, status FROM hr_leave_applications WHERE school_id = $1 AND employee_id = $2`, [
    schoolId,
    d.employeeId,
  ]);
  if (hasOverlappingLeave(existing.rows, d.startDate, d.endDate)) {
    return res.status(409).json({ message: 'Employee already has an overlapping pending or approved leave' });
  }

  const totalDays = calculateLeaveDays({ startDate: d.startDate, endDate: d.endDate, isHalfDay: d.isHalfDay });
  if (totalDays <= 0) return res.status(400).json({ message: 'Selected date range has 0 working days' });

  const r = await query(
    `INSERT INTO hr_leave_applications (school_id, employee_id, leave_type_id, start_date, end_date, total_days, is_half_day, reason, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING') RETURNING *`,
    [schoolId, d.employeeId, d.leaveTypeId, d.startDate, d.endDate, totalDays, d.isHalfDay, d.reason.trim()]
  );
  res.status(201).json({ application: r.rows[0] });
});

router.post('/leave/applications/:id/approve', requirePermission('hr.leave.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const app = await withTransaction(async (client) => {
    const curRes = await client.query(
      `SELECT la.*, e.user_id AS employee_user_id
       FROM hr_leave_applications la
       JOIN employees e ON e.id = la.employee_id
       WHERE la.id = $1 AND la.school_id = $2 FOR UPDATE OF la`,
      [req.params.id, schoolId]
    );
    if (curRes.rows.length === 0) throw Object.assign(new Error('Leave application not found'), { status: 404 });
    const lv = curRes.rows[0];
    if (lv.status !== 'PENDING') throw Object.assign(new Error('Leave application is already decided'), { status: 400 });

    const check = canApproveLeave({ applicantUserId: lv.employee_user_id, approverUserId: req.user.id });
    if (!check.allowed) throw Object.assign(new Error(check.reason), { status: 403 });

    const up = await client.query(
      `UPDATE hr_leave_applications SET status = 'APPROVED', approver_user_id = $1, decision_reason = $2, decided_at = NOW()
       WHERE id = $3 RETURNING *`,
      [req.user.id, req.body.reason || 'Approved', lv.id]
    );

    const lastBal = await client.query(
      `SELECT balance_after FROM hr_leave_balance_ledger WHERE school_id = $1 AND employee_id = $2 AND leave_type_id = $3 ORDER BY created_at DESC LIMIT 1`,
      [schoolId, lv.employee_id, lv.leave_type_id]
    );
    const prevBal = Number(lastBal.rows[0]?.balance_after ?? 12);
    const newBal = Number((prevBal - Number(lv.total_days)).toFixed(2));
    await client.query(
      `INSERT INTO hr_leave_balance_ledger (school_id, employee_id, leave_type_id, entry_type, days_delta, balance_after, reference_note, created_by)
       VALUES ($1,$2,$3,'USAGE',$4,$5,'Approved Leave',$6)`,
      [schoolId, lv.employee_id, lv.leave_type_id, -Number(lv.total_days), newBal, req.user.id]
    );
    return up.rows[0];
  });
  res.json({ application: app });
});

router.post('/leave/applications/:id/reject', requirePermission('hr.leave.reject'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE hr_leave_applications SET status = 'REJECTED', approver_user_id = $1, decision_reason = $2, decided_at = NOW()
     WHERE id = $3 AND school_id = $4 AND status = 'PENDING' RETURNING *`,
    [req.user.id, req.body.reason || 'Rejected', req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Pending leave application not found' });
  res.json({ application: r.rows[0] });
});

// ==================== SALARY STRUCTURES & PAYROLL ====================

router.get('/payroll/salary-structures', requirePermission('hr.payroll.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM hr_salary_structures WHERE school_id = $1 ORDER BY created_at DESC`, [req.user.school_id]);
  res.json({ structures: r.rows });
});

router.post('/payroll/salary-structures', requirePermission('hr.payroll.salary-structure.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(150),
    basicPay: z.coerce.number().nonnegative(),
    hra: z.coerce.number().nonnegative().default(0),
    da: z.coerce.number().nonnegative().default(0),
    allowances: z.coerce.number().nonnegative().default(0),
    pfDeduction: z.coerce.number().nonnegative().default(0),
    esiDeduction: z.coerce.number().nonnegative().default(0),
    ptDeduction: z.coerce.number().nonnegative().default(0),
    tdsDeduction: z.coerce.number().nonnegative().default(0),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO hr_salary_structures (school_id, name, basic_pay, hra, da, allowances, pf_deduction, esi_deduction, pt_deduction, tds_deduction)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      req.user.school_id,
      d.name.trim(),
      fromPaise(toPaise(d.basicPay)),
      fromPaise(toPaise(d.hra)),
      fromPaise(toPaise(d.da)),
      fromPaise(toPaise(d.allowances)),
      fromPaise(toPaise(d.pfDeduction)),
      fromPaise(toPaise(d.esiDeduction)),
      fromPaise(toPaise(d.ptDeduction)),
      fromPaise(toPaise(d.tdsDeduction)),
    ]
  );
  res.status(201).json({ structure: r.rows[0] });
});

router.post('/payroll/employees/:id/assign-salary', requirePermission('hr.payroll.salary-structure.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ salaryStructureId: z.string().uuid() });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const assignment = await withTransaction(async (client) => {
    await client.query(`UPDATE hr_employee_salary_assignments SET is_active = FALSE WHERE school_id = $1 AND employee_id = $2`, [
      schoolId,
      req.params.id,
    ]);
    const ins = await client.query(
      `INSERT INTO hr_employee_salary_assignments (school_id, employee_id, salary_structure_id, is_active)
       VALUES ($1,$2,$3,TRUE) RETURNING *`,
      [schoolId, req.params.id, d.salaryStructureId]
    );
    return ins.rows[0];
  });
  res.status(201).json({ assignment });
});

router.get('/payroll/runs', requirePermission('hr.payroll.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM hr_payroll_runs WHERE school_id = $1 ORDER BY period_month DESC LIMIT 24`, [req.user.school_id]);
  res.json({ runs: r.rows });
});

router.post('/payroll/runs', requirePermission('hr.payroll.process'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    periodMonth: z.string().regex(/^\d{4}-\d{2}$/),
    workingDays: z.coerce.number().int().min(1).max(31).default(26),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const run = await withTransaction(async (client) => {
    const dup = await client.query(`SELECT id FROM hr_payroll_runs WHERE school_id = $1 AND period_month = $2`, [
      schoolId,
      d.periodMonth,
    ]);
    if (dup.rows.length > 0) throw Object.assign(new Error(`Payroll already exists for ${d.periodMonth}`), { status: 409 });

    const runRes = await client.query(
      `INSERT INTO hr_payroll_runs (school_id, period_month, working_days, status, created_by)
       VALUES ($1,$2,$3,'PROCESSED',$4) RETURNING *`,
      [schoolId, d.periodMonth, d.workingDays, req.user.id]
    );
    const createdRun = runRes.rows[0];

    const empRes = await client.query(
      `SELECT e.id, ss.basic_pay, ss.hra, ss.da, ss.allowances, ss.pf_deduction, ss.esi_deduction, ss.pt_deduction, ss.tds_deduction
       FROM employees e
       JOIN hr_employee_salary_assignments sa ON sa.employee_id = e.id AND sa.is_active = TRUE
       JOIN hr_salary_structures ss ON ss.id = sa.salary_structure_id
       WHERE e.school_id = $1 AND e.employment_status IN ('ACTIVE', 'PROBATION')`,
      [schoolId]
    );

    let totalGrossPaise = 0;
    let totalDedPaise = 0;
    let totalNetPaise = 0;

    for (const emp of empRes.rows) {
      const calc = calculateMonthlyPayrollPaise({
        basicPaise: toPaise(emp.basic_pay),
        hraPaise: toPaise(emp.hra),
        daPaise: toPaise(emp.da),
        allowancesPaise: toPaise(emp.allowances),
        pfPaise: toPaise(emp.pf_deduction),
        esiPaise: toPaise(emp.esi_deduction),
        ptPaise: toPaise(emp.pt_deduction),
        tdsPaise: toPaise(emp.tds_deduction),
        workingDays: d.workingDays,
        unpaidLeaveDays: 0,
      });

      totalGrossPaise += calc.grossPaise;
      totalDedPaise += calc.totalDeductionsPaise;
      totalNetPaise += calc.netPayablePaise;

      await client.query(
        `INSERT INTO hr_payroll_records (
           school_id, payroll_run_id, employee_id, working_days, paid_days, unpaid_leave_days,
           gross_salary, total_deductions, net_payable, calculation_snapshot
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          schoolId,
          createdRun.id,
          emp.id,
          calc.workingDays,
          calc.paidDays,
          calc.unpaidLeaveDays,
          fromPaise(calc.grossPaise),
          fromPaise(calc.totalDeductionsPaise),
          fromPaise(calc.netPayablePaise),
          JSON.stringify(calc),
        ]
      );
    }

    const up = await client.query(
      `UPDATE hr_payroll_runs SET total_gross = $1, total_deductions = $2, total_net = $3 WHERE id = $4 RETURNING *`,
      [fromPaise(totalGrossPaise), fromPaise(totalDedPaise), fromPaise(totalNetPaise), createdRun.id]
    );
    return up.rows[0];
  });
  res.status(201).json({ run });
});

router.get('/payroll/runs/:id', requirePermission('hr.payroll.view'), async (req, res) => {
  await ensureDatabaseReady();
  const [runRes, recRes] = await Promise.all([
    query(`SELECT * FROM hr_payroll_runs WHERE id = $1 AND school_id = $2`, [req.params.id, req.user.school_id]),
    query(
      `SELECT pr.*, e.first_name, e.last_name, e.employee_code
       FROM hr_payroll_records pr
       JOIN employees e ON e.id = pr.employee_id
       WHERE pr.payroll_run_id = $1 AND pr.school_id = $2 ORDER BY e.first_name ASC`,
      [req.params.id, req.user.school_id]
    ),
  ]);
  if (runRes.rows.length === 0) return res.status(404).json({ message: 'Payroll run not found' });
  res.json({ run: runRes.rows[0], records: recRes.rows });
});

router.post('/payroll/runs/:id/approve', requirePermission('hr.payroll.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const cur = await query(`SELECT * FROM hr_payroll_runs WHERE id = $1 AND school_id = $2`, [req.params.id, req.user.school_id]);
  if (cur.rows.length === 0) return res.status(404).json({ message: 'Payroll run not found' });
  const run = cur.rows[0];
  const check = canTransitionPayroll({
    currentStatus: run.status,
    nextStatus: 'APPROVED',
    creatorUserId: run.created_by,
    actorUserId: req.user.id,
    allowSelfApproval: String(req.user.role_slug || '').toLowerCase() === 'school-super-admin',
  });
  if (!check.allowed) return res.status(403).json({ message: check.reason });

  const up = await query(`UPDATE hr_payroll_runs SET status = 'APPROVED', approved_by = $1 WHERE id = $2 RETURNING *`, [
    req.user.id,
    run.id,
  ]);
  res.json({ run: up.rows[0] });
});

router.post('/payroll/runs/:id/finalize', requirePermission('hr.payroll.finalize'), async (req, res) => {
  await ensureDatabaseReady();
  const cur = await query(`SELECT * FROM hr_payroll_runs WHERE id = $1 AND school_id = $2`, [req.params.id, req.user.school_id]);
  if (cur.rows.length === 0) return res.status(404).json({ message: 'Payroll run not found' });
  const check = canTransitionPayroll({ currentStatus: cur.rows[0].status, nextStatus: 'FINALIZED' });
  if (!check.allowed) return res.status(400).json({ message: check.reason });

  const up = await query(`UPDATE hr_payroll_runs SET status = 'FINALIZED', finalized_at = NOW() WHERE id = $1 RETURNING *`, [
    cur.rows[0].id,
  ]);
  res.json({ run: up.rows[0] });
});

router.post('/payroll/records/:id/pay', requirePermission('hr.payroll.payment.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ paymentMode: z.string().default('BANK_TRANSFER'), paymentRef: z.string().min(2) });
  const d = schema.parse(req.body);
  const r = await query(
    `UPDATE hr_payroll_records
     SET payment_status = 'PAID', payment_mode = $1, payment_ref = $2, paid_at = NOW()
     WHERE id = $3 AND school_id = $4 AND payment_status = 'PENDING' RETURNING *`,
    [d.paymentMode, d.paymentRef.trim(), req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Pending payroll record not found' });
  res.json({ record: r.rows[0] });
});

// ==================== LOANS & EXITS ====================

router.get('/loans', requirePermission('hr.loan.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT l.*, e.first_name, e.last_name, e.employee_code
     FROM hr_loans_advances l
     JOIN employees e ON e.id = l.employee_id
     WHERE l.school_id = $1 ORDER BY l.created_at DESC`,
    [req.user.school_id]
  );
  res.json({ loans: r.rows });
});

router.post('/loans', requirePermission('hr.loan.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    employeeId: z.string().uuid(),
    recordType: z.enum(['LOAN', 'ADVANCE']).default('ADVANCE'),
    principalAmount: z.coerce.number().positive(),
    monthlyDeduction: z.coerce.number().nonnegative().default(0),
    reason: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const amt = fromPaise(toPaise(d.principalAmount));
  const r = await query(
    `INSERT INTO hr_loans_advances (school_id, employee_id, record_type, principal_amount, monthly_deduction, outstanding_balance, reason)
     VALUES ($1,$2,$3,$4,$5,$4,$6) RETURNING *`,
    [req.user.school_id, d.employeeId, d.recordType, amt, fromPaise(toPaise(d.monthlyDeduction)), d.reason || null]
  );
  res.status(201).json({ loan: r.rows[0] });
});

router.get('/exits', requirePermission('hr.exit.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT x.*, e.first_name, e.last_name, e.employee_code
     FROM hr_employee_exits x
     JOIN employees e ON e.id = x.employee_id
     WHERE x.school_id = $1 ORDER BY x.created_at DESC`,
    [req.user.school_id]
  );
  res.json({ exits: r.rows });
});

router.post('/exits', requirePermission('hr.exit.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    employeeId: z.string().uuid(),
    resignationDate: z.string().default(new Date().toISOString().slice(0, 10)),
    lastWorkingDay: z.string().optional(),
    noticePeriodDays: z.coerce.number().int().min(0).default(30),
    remarks: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO hr_employee_exits (school_id, employee_id, resignation_date, last_working_day, notice_period_days, remarks)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.user.school_id, d.employeeId, d.resignationDate, d.lastWorkingDay || null, d.noticePeriodDays, d.remarks || null]
  );
  res.status(201).json({ exit: r.rows[0] });
});

module.exports = router;

const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const { validateDocumentFile } = require('../utils/admissionHelpers');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

const ALLOWED_STUDENT_STATUSES = [
  'ACTIVE',
  'ON_LEAVE',
  'TRANSFERRED',
  'WITHDRAWN',
  'GRADUATED',
  'INACTIVE',
  'ARCHIVED',
];

async function generateStudentAdmissionNo(client, schoolId) {
  const year = new Date().getFullYear();
  const countRes = await client.query(
    `SELECT COUNT(*)::int AS cnt FROM students WHERE school_id = $1`,
    [schoolId]
  );
  const next = (countRes.rows[0]?.cnt ?? 0) + 1;
  return `ADM-${year}-${String(next).padStart(4, '0')}`;
}

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('students.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [statsRes, classDistRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_admissions,
         COUNT(*) FILTER (WHERE LOWER(COALESCE(gender,'')) = 'male')::int AS boys,
         COUNT(*) FILTER (WHERE LOWER(COALESCE(gender,'')) = 'female')::int AS girls,
         COUNT(*) FILTER (WHERE status = 'ON_LEAVE')::int AS on_leave,
         COUNT(*) FILTER (WHERE status IN ('INACTIVE','TRANSFERRED','WITHDRAWN','ARCHIVED'))::int AS inactive
       FROM students
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COALESCE(class_name, 'Unassigned') AS class_name, COUNT(*)::int AS count
       FROM students
       WHERE school_id = $1 AND status NOT IN ('ARCHIVED')
       GROUP BY 1
       ORDER BY 2 DESC`,
      [schoolId]
    ),
    query(
      `SELECT id, admission_no, full_name, class_name, section, status, admission_date, created_at
       FROM students
       WHERE school_id = $1
       ORDER BY created_at DESC
       LIMIT 6`,
      [schoolId]
    ),
  ]);

  const s = statsRes.rows[0] || {};
  return res.json({
    stats: {
      totalStudents: s.total ?? 0,
      activeStudents: s.active ?? 0,
      newAdmissions: s.new_admissions ?? 0,
      boys: s.boys ?? 0,
      girls: s.girls ?? 0,
      onLeave: s.on_leave ?? 0,
      inactiveStudents: s.inactive ?? 0,
    },
    classDistribution: classDistRes.rows,
    recentStudents: recentRes.rows,
  });
});

// ==================== GUARDIAN SEARCH ====================

router.get('/guardians/search', requirePermission('students.guardians.view'), async (req, res) => {
  await ensureDatabaseReady();
  const q = String(req.query.q || '').trim();
  const params = [req.user.school_id];
  let where = 'school_id = $1';
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (full_name ILIKE $2 OR mobile ILIKE $2 OR COALESCE(email,'') ILIKE $2)`;
  }
  const { rows } = await query(
    `SELECT id, full_name, mobile, email, occupation, invitation_status
     FROM guardians WHERE ${where} ORDER BY full_name ASC LIMIT 20`,
    params
  );
  return res.json({ guardians: rows });
});

// ==================== IMPORT / EXPORT ====================

router.get('/import/template', requirePermission('students.import'), (_req, res) => {
  const csv =
    'firstName,lastName,dob,gender,className,admissionNo,guardianName,guardianMobile,relationship,city,state,postalCode\n' +
    'Aarav,Sharma,2016-04-12,Male,Class 1,,Rajesh Sharma,9876543210,Father,New Delhi,Delhi,110001\n';
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="students-import-template.csv"');
  return res.send(csv);
});

router.post('/import/preview', requirePermission('students.import'), async (req, res) => {
  await ensureDatabaseReady();
  const { fileName = 'import.csv', csvText } = z
    .object({ fileName: z.string().default('import.csv'), csvText: z.string().min(5) })
    .parse(req.body);

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return res.status(400).json({ message: 'CSV must contain a header row and at least one student row' });
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  const schoolId = req.user.school_id;

  const [existingAdmRes, classesRes] = await Promise.all([
    query(`SELECT admission_no FROM students WHERE school_id = $1`, [schoolId]),
    query(`SELECT id, name FROM classes WHERE school_id = $1`, [schoolId]),
  ]);

  const existingAdmSet = new Set(existingAdmRes.rows.map((r) => r.admission_no.toUpperCase()));
  const classMap = new Map(classesRes.rows.map((c) => [c.name.toLowerCase(), c]));
  const seenAdmInFile = new Set();

  const parsedRows = [];
  let validCount = 0;
  let errorCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(',').map((v) => v.trim());
    const rowObj = {};
    headers.forEach((h, idx) => {
      rowObj[h] = vals[idx] || '';
    });

    const errors = [];
    if (!rowObj.firstName) errors.push('Missing firstName');
    if (!rowObj.lastName) errors.push('Missing lastName');
    if (!rowObj.guardianName || !rowObj.guardianMobile) errors.push('Missing guardianName or guardianMobile');
    if (rowObj.admissionNo) {
      const upper = rowObj.admissionNo.toUpperCase();
      if (existingAdmSet.has(upper)) errors.push(`Duplicate admissionNo ${rowObj.admissionNo}`);
      if (seenAdmInFile.has(upper)) errors.push(`Repeated admissionNo ${rowObj.admissionNo} in file`);
      seenAdmInFile.add(upper);
    }
    if (rowObj.className && !classMap.has(rowObj.className.toLowerCase())) {
      errors.push(`Unknown class "${rowObj.className}"`);
    }

    const isValid = errors.length === 0;
    if (isValid) validCount++;
    else errorCount++;

    parsedRows.push({
      rowNumber: i,
      rawData: rowObj,
      status: isValid ? 'VALID' : 'ERROR',
      errorMessage: errors.join('; ') || null,
    });
  }

  const job = await withTransaction(async (client) => {
    const jobRes = await client.query(
      `INSERT INTO student_import_jobs (
         school_id, file_name, total_rows, valid_rows, error_rows, status, created_by, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,'PREVIEWED',$6,$7) RETURNING *`,
      [
        schoolId,
        fileName,
        parsedRows.length,
        validCount,
        errorCount,
        req.user.id,
        req.user.full_name || 'Admin',
      ]
    );
    const j = jobRes.rows[0];
    for (const pr of parsedRows) {
      await client.query(
        `INSERT INTO student_import_rows (job_id, row_number, raw_data, status, error_message)
         VALUES ($1,$2,$3::jsonb,$4,$5)`,
        [j.id, pr.rowNumber, JSON.stringify(pr.rawData), pr.status, pr.errorMessage]
      );
    }
    return j;
  });

  return res.json({ job, rows: parsedRows });
});

router.post('/import/execute', requirePermission('students.import'), async (req, res) => {
  await ensureDatabaseReady();
  const { jobId } = z.object({ jobId: z.string().uuid() }).parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const jobRes = await client.query(
      `SELECT * FROM student_import_jobs WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [jobId, schoolId]
    );
    if (jobRes.rows.length === 0) {
      throw Object.assign(new Error('Import job not found'), { status: 404 });
    }
    const job = jobRes.rows[0];
    if (job.status === 'COMPLETED') {
      return { alreadyCompleted: true, importedCount: job.imported_rows };
    }

    const rowsRes = await client.query(
      `SELECT * FROM student_import_rows WHERE job_id = $1 AND status = 'VALID' ORDER BY row_number ASC`,
      [jobId]
    );
    const classesRes = await client.query(`SELECT id, name FROM classes WHERE school_id = $1`, [schoolId]);
    const classMap = new Map(classesRes.rows.map((c) => [c.name.toLowerCase(), c]));
    const activeSessRes = await client.query(
      `SELECT id FROM academic_sessions WHERE school_id = $1 AND is_active = TRUE LIMIT 1`,
      [schoolId]
    );
    const sessionId = activeSessRes.rows[0]?.id || null;

    let imported = 0;
    for (const r of rowsRes.rows) {
      const d = r.raw_data;
      const admNo = d.admissionNo || (await generateStudentAdmissionNo(client, schoolId));
      const fullName = [d.firstName, d.lastName].filter(Boolean).join(' ');
      const cls = d.className ? classMap.get(String(d.className).toLowerCase()) : null;

      const stuIns = await client.query(
        `INSERT INTO students (
           school_id, admission_no, full_name, first_name, last_name, dob, gender,
           class_name, class_id, academic_session_id, status, is_active
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ACTIVE',TRUE)
         ON CONFLICT (school_id, admission_no) DO NOTHING
         RETURNING id`,
        [
          schoolId,
          admNo,
          fullName,
          d.firstName,
          d.lastName,
          d.dob || null,
          d.gender || null,
          cls?.name || d.className || null,
          cls?.id || null,
          sessionId,
        ]
      );
      if (stuIns.rows.length === 0) continue;
      const studentId = stuIns.rows[0].id;

      if (sessionId && cls?.id) {
        await client.query(
          `INSERT INTO student_enrollments (school_id, student_id, academic_session_id, class_id, status)
           VALUES ($1,$2,$3,$4,'ENROLLED') ON CONFLICT DO NOTHING`,
          [schoolId, studentId, sessionId, cls.id]
        );
      }

      if (d.guardianMobile && d.guardianName) {
        const gIns = await client.query(
          `INSERT INTO guardians (school_id, full_name, mobile)
           VALUES ($1,$2,$3)
           ON CONFLICT (school_id, mobile) DO UPDATE SET full_name = EXCLUDED.full_name
           RETURNING id`,
          [schoolId, d.guardianName, d.guardianMobile]
        );
        await client.query(
          `INSERT INTO student_guardians (school_id, student_id, guardian_id, relationship, is_primary)
           VALUES ($1,$2,$3,$4,TRUE) ON CONFLICT DO NOTHING`,
          [schoolId, studentId, gIns.rows[0].id, d.relationship || 'Parent']
        );
      }
      imported++;
    }

    await client.query(
      `UPDATE student_import_jobs SET imported_rows = $1, status = 'COMPLETED' WHERE id = $2`,
      [imported, jobId]
    );
    return { alreadyCompleted: false, importedCount: imported };
  });

  return res.json(result);
});

router.get('/export', requirePermission('students.export'), async (req, res) => {
  await ensureDatabaseReady();
  const { status, classId, gender } = req.query;
  const params = [req.user.school_id];
  const where = ['s.school_id = $1'];

  if (status && status !== 'ALL') {
    params.push(String(status));
    where.push(`s.status = $${params.length}`);
  }
  if (classId) {
    params.push(String(classId));
    where.push(`s.class_id = $${params.length}`);
  }
  if (gender && gender !== 'ALL') {
    params.push(String(gender));
    where.push(`LOWER(COALESCE(s.gender,'')) = LOWER($${params.length})`);
  }

  const { rows } = await query(
    `SELECT s.admission_no, s.full_name, s.gender, s.class_name, s.section, s.status, s.admission_date,
            g.full_name AS guardian_name, g.mobile AS guardian_mobile
     FROM students s
     LEFT JOIN LATERAL (
       SELECT gu.full_name, gu.mobile
       FROM student_guardians sg
       JOIN guardians gu ON gu.id = sg.guardian_id
       WHERE sg.student_id = s.id
       ORDER BY sg.is_primary DESC LIMIT 1
     ) g ON TRUE
     WHERE ${where.join(' AND ')}
     ORDER BY s.admission_no ASC`,
    params
  );

  await query(
    `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
     VALUES ($1, 'Exported Student Directory', $2, 'Students', $3)`,
    [req.user.school_id, `Exported ${rows.length} student records`, req.user.full_name || 'Staff']
  );

  return res.json({ students: rows });
});

// ==================== STUDENT DIRECTORY CRUD ====================

router.get('/', requirePermission('students.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { q, status, classId, sectionId, gender, sessionId, page = '1', limit = '25' } = req.query;
  const params = [req.user.school_id];
  const where = ['s.school_id = $1'];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    where.push(
      `(s.full_name ILIKE $${params.length} OR s.admission_no ILIKE $${params.length} OR COALESCE(s.registration_no,'') ILIKE $${params.length} OR COALESCE(g.full_name,'') ILIKE $${params.length} OR COALESCE(g.mobile,'') ILIKE $${params.length})`
    );
  }
  if (status && status !== 'ALL') {
    params.push(String(status));
    where.push(`s.status = $${params.length}`);
  }
  if (classId) {
    params.push(String(classId));
    where.push(`s.class_id = $${params.length}`);
  }
  if (sectionId) {
    params.push(String(sectionId));
    where.push(`s.section_id = $${params.length}`);
  }
  if (gender && gender !== 'ALL') {
    params.push(String(gender));
    where.push(`LOWER(COALESCE(s.gender,'')) = LOWER($${params.length})`);
  }
  if (sessionId) {
    params.push(String(sessionId));
    where.push(`s.academic_session_id = $${params.length}`);
  }

  const lim = Math.min(100, Math.max(1, Number(limit) || 25));
  const offset = (Math.max(1, Number(page) || 1) - 1) * lim;
  params.push(lim, offset);

  const { rows } = await query(
    `SELECT s.*, g.full_name AS primary_guardian_name, g.mobile AS primary_guardian_mobile
     FROM students s
     LEFT JOIN LATERAL (
       SELECT gu.full_name, gu.mobile
       FROM student_guardians sg
       JOIN guardians gu ON gu.id = sg.guardian_id
       WHERE sg.student_id = s.id
       ORDER BY sg.is_primary DESC LIMIT 1
     ) g ON TRUE
     WHERE ${where.join(' AND ')}
     ORDER BY s.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.json({ students: rows });
});

const createStudentSchema = z.object({
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional().nullable(),
  lastName: z.string().trim().min(1),
  dob: z.string().min(8),
  gender: z.string().min(1),
  bloodGroup: z.string().optional().nullable(),
  nationality: z.string().default('Indian'),
  academicSessionId: z.string().uuid().optional().nullable(),
  classId: z.string().uuid().optional().nullable(),
  sectionId: z.string().uuid().optional().nullable(),
  admissionNo: z.string().trim().optional().nullable(),
  admissionDate: z.string().optional().nullable(),
  previousSchool: z.string().optional().nullable(),
  previousClass: z.string().optional().nullable(),
  previousSession: z.string().optional().nullable(),
  guardians: z
    .array(
      z.object({
        existingGuardianId: z.string().uuid().optional().nullable(),
        fullName: z.string().trim().min(2),
        relationship: z.string().default('Parent'),
        mobile: z.string().trim().min(7).max(20),
        email: z.string().optional().nullable(),
        occupation: z.string().optional().nullable(),
        isPrimary: z.boolean().default(false),
        isEmergency: z.boolean().default(false),
        authorizedPickup: z.boolean().default(false),
      })
    )
    .min(1),
  address: z
    .object({
      currentAddress: z.string().trim().min(3),
      permanentAddress: z.string().optional().nullable(),
      sameAsCurrent: z.boolean().default(true),
      city: z.string().trim().min(2),
      state: z.string().trim().min(2),
      postalCode: z.string().trim().min(3),
      country: z.string().default('India'),
    })
    .optional(),
});

router.post('/', requirePermission('students.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = createStudentSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const student = await withTransaction(async (client) => {
    const admNo = data.admissionNo?.trim() || (await generateStudentAdmissionNo(client, schoolId));
    const dupRes = await client.query(
      `SELECT id FROM students WHERE school_id = $1 AND UPPER(admission_no) = UPPER($2)`,
      [schoolId, admNo]
    );
    if (dupRes.rows.length > 0) {
      throw Object.assign(new Error(`Admission number "${admNo}" already exists`), { status: 409 });
    }

    let className = null;
    if (data.classId) {
      const cRes = await client.query(`SELECT name FROM classes WHERE id = $1 AND school_id = $2`, [
        data.classId,
        schoolId,
      ]);
      className = cRes.rows[0]?.name || null;
    }

    let sectionName = null;
    if (data.sectionId) {
      const secRes = await client.query(`SELECT name FROM class_sections WHERE id = $1`, [data.sectionId]);
      sectionName = secRes.rows[0]?.name || null;
    }

    const fullName = [data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ');
    const ins = await client.query(
      `INSERT INTO students (
         school_id, admission_no, full_name, first_name, middle_name, last_name,
         dob, gender, blood_group, nationality, class_id, class_name, section_id, section,
         academic_session_id, admission_date, previous_school, previous_class, previous_session,
         status, is_active
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14,$15,COALESCE($16::date, CURRENT_DATE),$17,$18,$19,'ACTIVE',TRUE)
       RETURNING *`,
      [
        schoolId,
        admNo,
        fullName,
        data.firstName,
        data.middleName || null,
        data.lastName,
        data.dob,
        data.gender,
        data.bloodGroup || null,
        data.nationality || 'Indian',
        data.classId || null,
        className,
        data.sectionId || null,
        sectionName,
        data.academicSessionId || null,
        data.admissionDate || null,
        data.previousSchool || null,
        data.previousClass || null,
        data.previousSession || null,
      ]
    );
    const stu = ins.rows[0];

    if (data.academicSessionId && data.classId) {
      await client.query(
        `INSERT INTO student_enrollments (school_id, student_id, academic_session_id, class_id, section_id, status)
         VALUES ($1,$2,$3,$4,$5,'ENROLLED')`,
        [schoolId, stu.id, data.academicSessionId, data.classId, data.sectionId || null]
      );
    }

    if (data.address) {
      await client.query(
        `INSERT INTO student_addresses (
           school_id, student_id, current_address, permanent_address, same_as_current, city, state, postal_code, country
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          schoolId,
          stu.id,
          data.address.currentAddress,
          data.address.sameAsCurrent ? data.address.currentAddress : data.address.permanentAddress || null,
          data.address.sameAsCurrent,
          data.address.city,
          data.address.state,
          data.address.postalCode,
          data.address.country || 'India',
        ]
      );
    }

    for (const g of data.guardians) {
      let guardianId = g.existingGuardianId;
      if (!guardianId) {
        const gIns = await client.query(
          `INSERT INTO guardians (school_id, full_name, mobile, email, occupation)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (school_id, mobile) DO UPDATE SET full_name = EXCLUDED.full_name
           RETURNING id`,
          [schoolId, g.fullName, g.mobile, g.email || null, g.occupation || null]
        );
        guardianId = gIns.rows[0].id;
      }
      await client.query(
        `INSERT INTO student_guardians (
           school_id, student_id, guardian_id, relationship, is_primary, is_emergency, authorized_pickup
         ) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (student_id, guardian_id) DO NOTHING`,
        [schoolId, stu.id, guardianId, g.relationship, g.isPrimary, g.isEmergency, g.authorizedPickup]
      );
    }

    await client.query(
      `INSERT INTO student_status_history (school_id, student_id, from_status, to_status, reason, changed_by, changed_by_name)
       VALUES ($1,$2,NULL,'ACTIVE','Initial student registration',$3,$4)`,
      [schoolId, stu.id, req.user.id, req.user.full_name || 'Staff']
    );

    return stu;
  });

  return res.status(201).json({ student });
});

router.get('/:id', requirePermission('students.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const stuId = req.params.id;

  const stuRes = await query(`SELECT * FROM students WHERE id = $1 AND school_id = $2`, [stuId, schoolId]);
  if (stuRes.rows.length === 0) return res.status(404).json({ message: 'Student not found' });

  const [addrRes, guardsRes, docsRes, enrollRes, statusHistRes, profileHistRes] = await Promise.all([
    query(`SELECT * FROM student_addresses WHERE student_id = $1`, [stuId]),
    query(
      `SELECT sg.*, g.full_name, g.mobile, g.email, g.occupation, g.invitation_status
       FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE sg.student_id = $1
       ORDER BY sg.is_primary DESC`,
      [stuId]
    ),
    query(`SELECT * FROM student_documents WHERE student_id = $1 ORDER BY uploaded_at DESC`, [stuId]),
    query(
      `SELECT se.*, s.name AS session_name, c.name AS class_name, cs.name AS section_name
       FROM student_enrollments se
       JOIN academic_sessions s ON s.id = se.academic_session_id
       JOIN classes c ON c.id = se.class_id
       LEFT JOIN class_sections cs ON cs.id = se.section_id
       WHERE se.student_id = $1
       ORDER BY se.enrolled_at DESC`,
      [stuId]
    ),
    query(`SELECT * FROM student_status_history WHERE student_id = $1 ORDER BY created_at DESC`, [stuId]),
    query(`SELECT * FROM student_profile_history WHERE student_id = $1 ORDER BY created_at DESC`, [stuId]),
  ]);

  return res.json({
    student: stuRes.rows[0],
    address: addrRes.rows[0] || null,
    guardians: guardsRes.rows,
    documents: docsRes.rows,
    enrollments: enrollRes.rows,
    statusHistory: statusHistRes.rows,
    profileHistory: profileHistRes.rows,
  });
});

router.patch('/:id', requirePermission('students.update'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      firstName: z.string().trim().min(1).optional(),
      middleName: z.string().trim().optional().nullable(),
      lastName: z.string().trim().min(1).optional(),
      bloodGroup: z.string().optional().nullable(),
      nationality: z.string().optional().nullable(),
      gender: z.string().optional(),
      currentAddress: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postalCode: z.string().optional(),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM students WHERE id = $1 AND school_id = $2`, [
      req.params.id,
      req.user.school_id,
    ]);
    if (curRes.rows.length === 0) return null;
    const cur = curRes.rows[0];
    const fn = data.firstName ?? cur.first_name;
    const mn = data.middleName !== undefined ? data.middleName : cur.middle_name;
    const ln = data.lastName ?? cur.last_name;
    const fullName = [fn, mn, ln].filter(Boolean).join(' ') || cur.full_name;

    const { rows } = await client.query(
      `UPDATE students
       SET first_name = $1, middle_name = $2, last_name = $3, full_name = $4,
           blood_group = $5, nationality = $6, gender = $7, updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [
        fn,
        mn,
        ln,
        fullName,
        data.bloodGroup !== undefined ? data.bloodGroup : cur.blood_group,
        data.nationality !== undefined ? data.nationality : cur.nationality,
        data.gender ?? cur.gender,
        cur.id,
      ]
    );

    if (data.currentAddress && data.city && data.state && data.postalCode) {
      await client.query(
        `INSERT INTO student_addresses (school_id, student_id, current_address, same_as_current, city, state, postal_code)
         VALUES ($1,$2,$3,TRUE,$4,$5,$6)
         ON CONFLICT (student_id) DO UPDATE SET
           current_address = EXCLUDED.current_address, city = EXCLUDED.city,
           state = EXCLUDED.state, postal_code = EXCLUDED.postal_code, updated_at = NOW()`,
        [req.user.school_id, cur.id, data.currentAddress, data.city, data.state, data.postalCode]
      );
    }

    await client.query(
      `INSERT INTO student_profile_history (school_id, student_id, action, changes, changed_by, changed_by_name)
       VALUES ($1,$2,'PROFILE_UPDATE',$3::jsonb,$4,$5)`,
      [req.user.school_id, cur.id, JSON.stringify(data), req.user.id, req.user.full_name || 'Staff']
    );
    return rows[0];
  });

  if (!updated) return res.status(404).json({ message: 'Student not found' });
  return res.json({ student: updated });
});

router.post('/:id/status', requirePermission('students.status.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { status, reason } = z
    .object({
      status: z.enum(ALLOWED_STUDENT_STATUSES),
      reason: z.string().optional().nullable(),
    })
    .parse(req.body);

  if (['TRANSFERRED', 'WITHDRAWN', 'ARCHIVED'].includes(status) && (!reason || reason.trim().length < 3)) {
    return res.status(400).json({ message: `A reason is required when marking a student ${status}` });
  }

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM students WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      req.params.id,
      req.user.school_id,
    ]);
    if (curRes.rows.length === 0) return null;
    const cur = curRes.rows[0];
    const isActive = status === 'ACTIVE' || status === 'ON_LEAVE';

    const { rows } = await client.query(
      `UPDATE students SET status = $1, is_active = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [status, isActive, cur.id]
    );
    await client.query(
      `INSERT INTO student_status_history (school_id, student_id, from_status, to_status, reason, changed_by, changed_by_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [req.user.school_id, cur.id, cur.status, status, reason || null, req.user.id, req.user.full_name || 'Staff']
    );
    return rows[0];
  });

  if (!updated) return res.status(404).json({ message: 'Student not found' });
  return res.json({ student: updated });
});

router.post('/:id/guardians', requirePermission('students.guardians.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      existingGuardianId: z.string().uuid().optional().nullable(),
      fullName: z.string().trim().min(2).optional(),
      mobile: z.string().trim().min(7).optional(),
      email: z.string().optional().nullable(),
      relationship: z.string().default('Guardian'),
      isPrimary: z.boolean().default(false),
      isEmergency: z.boolean().default(false),
      authorizedPickup: z.boolean().default(false),
    })
    .parse(req.body);

  let guardianId = data.existingGuardianId;
  if (!guardianId) {
    if (!data.fullName || !data.mobile) {
      return res.status(400).json({ message: 'Guardian name and mobile are required' });
    }
    const gIns = await query(
      `INSERT INTO guardians (school_id, full_name, mobile, email)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (school_id, mobile) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [req.user.school_id, data.fullName, data.mobile, data.email || null]
    );
    guardianId = gIns.rows[0].id;
  }

  await query(
    `INSERT INTO student_guardians (school_id, student_id, guardian_id, relationship, is_primary, is_emergency, authorized_pickup)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (student_id, guardian_id) DO UPDATE SET
       relationship = EXCLUDED.relationship, is_primary = EXCLUDED.is_primary,
       is_emergency = EXCLUDED.is_emergency, authorized_pickup = EXCLUDED.authorized_pickup`,
    [req.user.school_id, req.params.id, guardianId, data.relationship, data.isPrimary, data.isEmergency, data.authorizedPickup]
  );

  return res.status(201).json({ linked: true, guardianId });
});

router.post('/:id/documents', requirePermission('students.documents.upload'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      documentType: z.string().trim().min(2),
      fileName: z.string().trim().min(3),
      fileUrl: z.string().url(),
      mimeType: z.string().optional(),
      fileSize: z.number().int().positive().optional(),
    })
    .parse(req.body);

  const errMsg = validateDocumentFile(data);
  if (errMsg) return res.status(400).json({ message: errMsg });

  const { rows } = await query(
    `INSERT INTO student_documents (
       school_id, student_id, document_type, file_name, file_url, mime_type, file_size,
       verification_status, uploaded_by, uploaded_by_name
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING',$8,$9) RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.documentType,
      data.fileName,
      data.fileUrl,
      data.mimeType || 'application/pdf',
      data.fileSize || 0,
      req.user.id,
      req.user.full_name || 'Staff',
    ]
  );
  return res.status(201).json({ document: rows[0] });
});

router.delete('/:id/documents/:documentId', requirePermission('students.documents.delete'), async (req, res) => {
  await ensureDatabaseReady();
  await query(`DELETE FROM student_documents WHERE id = $1 AND student_id = $2 AND school_id = $3`, [
    req.params.documentId,
    req.params.id,
    req.user.school_id,
  ]);
  return res.json({ deleted: true });
});

module.exports = router;

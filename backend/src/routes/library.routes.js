const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  calculateDueDate,
  calculateLibraryFinePaise,
  canMemberBorrow,
  canRenewLoan,
  fromPaise,
  generateLibraryBarcodePayload,
  generateLibraryNumber,
  toPaise,
} = require('../utils/libraryEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

const DEFAULT_POLICIES = {
  STUDENT: {
    maxBooks: 3,
    maxReservations: 2,
    issueDays: 14,
    maxRenewals: 2,
    graceDays: 2,
    finePerDay: 5,
    maxFineCap: 200,
    reservationHoldDays: 3,
    replacementMultiplier: 1,
    skipHolidaysDueDate: true,
    allowOverdueRenewal: false,
  },
  TEACHER: {
    maxBooks: 8,
    maxReservations: 4,
    issueDays: 30,
    maxRenewals: 3,
    graceDays: 5,
    finePerDay: 5,
    maxFineCap: 300,
    reservationHoldDays: 5,
    replacementMultiplier: 1,
    skipHolidaysDueDate: true,
    allowOverdueRenewal: true,
  },
  STAFF: {
    maxBooks: 4,
    maxReservations: 2,
    issueDays: 21,
    maxRenewals: 2,
    graceDays: 3,
    finePerDay: 5,
    maxFineCap: 200,
    reservationHoldDays: 3,
    replacementMultiplier: 1,
    skipHolidaysDueDate: true,
    allowOverdueRenewal: false,
  },
};

async function getMemberPolicy(client, schoolId, memberType) {
  const type = ['STUDENT', 'TEACHER', 'STAFF'].includes(memberType) ? memberType : 'STAFF';
  const res = await client.query(
    `SELECT * FROM library_policies WHERE school_id = $1 AND member_type = $2`,
    [schoolId, type]
  );
  if (res.rows.length > 0) {
    const p = res.rows[0];
    return {
      memberType: type,
      maxBooks: p.max_books,
      maxReservations: p.max_reservations,
      issueDays: p.issue_days,
      maxRenewals: p.max_renewals,
      graceDays: p.grace_days,
      finePerDay: Number(p.fine_per_day),
      maxFineCap: Number(p.max_fine_cap),
      reservationHoldDays: p.reservation_hold_days,
      replacementMultiplier: Number(p.replacement_multiplier),
      skipHolidaysDueDate: p.skip_holidays_due_date,
      allowOverdueRenewal: p.allow_overdue_renewal,
    };
  }
  return { memberType: type, ...DEFAULT_POLICIES[type] };
}

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('library.dashboard.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [booksRes, copiesRes, loansRes, resRes, membersRes, finesRes, catDistRes, recentLoansRes, overdueRes] =
    await Promise.all([
      query(`SELECT COUNT(*)::int AS total_books FROM library_books WHERE school_id = $1 AND status = 'ACTIVE'`, [schoolId]),
      query(
        `SELECT
           COUNT(*)::int AS total_copies,
           COUNT(*) FILTER (WHERE availability_status = 'AVAILABLE')::int AS available_copies,
           COUNT(*) FILTER (WHERE availability_status = 'ISSUED')::int AS issued_copies,
           COUNT(*) FILTER (WHERE availability_status = 'LOST')::int AS lost_books,
           COUNT(*) FILTER (WHERE availability_status = 'DAMAGED')::int AS damaged_books
         FROM library_book_copies WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE status = 'ISSUED' AND due_date < CURRENT_DATE)::int AS overdue_books
         FROM library_loans WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE status IN ('WAITING', 'READY_FOR_PICKUP'))::int AS reserved_books
         FROM library_reservations WHERE school_id = $1`,
        [schoolId]
      ),
      query(`SELECT COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_members FROM library_members WHERE school_id = $1`, [
        schoolId,
      ]),
      query(
        `SELECT COALESCE(SUM(amount - paid_amount - waived_amount), 0)::numeric(12,2) AS outstanding_fines
         FROM library_fines WHERE school_id = $1 AND status = 'PENDING'`,
        [schoolId]
      ),
      query(
        `SELECT COALESCE(c.name, 'Uncategorized') AS category, COUNT(b.id)::int AS count
         FROM library_books b
         LEFT JOIN library_categories c ON c.id = b.category_id
         WHERE b.school_id = $1 AND b.status = 'ACTIVE'
         GROUP BY COALESCE(c.name, 'Uncategorized')
         ORDER BY count DESC LIMIT 8`,
        [schoolId]
      ),
      query(
        `SELECT l.id, l.issue_number, l.issue_date, l.due_date, l.status,
                b.title AS book_title, c.accession_number, m.full_name AS member_name, m.member_number
         FROM library_loans l
         JOIN library_books b ON b.id = l.book_id
         JOIN library_book_copies c ON c.id = l.copy_id
         JOIN library_members m ON m.id = l.member_id
         WHERE l.school_id = $1
         ORDER BY l.created_at DESC LIMIT 8`,
        [schoolId]
      ),
      query(
        `SELECT l.id, l.issue_number, l.due_date,
                (CURRENT_DATE - l.due_date)::int AS overdue_days,
                b.title AS book_title, c.accession_number, m.full_name AS member_name, m.member_number
         FROM library_loans l
         JOIN library_books b ON b.id = l.book_id
         JOIN library_book_copies c ON c.id = l.copy_id
         JOIN library_members m ON m.id = l.member_id
         WHERE l.school_id = $1 AND l.status = 'ISSUED' AND l.due_date < CURRENT_DATE
         ORDER BY l.due_date ASC LIMIT 10`,
        [schoolId]
      ),
    ]);

  res.json({
    stats: {
      totalBooks: booksRes.rows[0]?.total_books || 0,
      totalCopies: copiesRes.rows[0]?.total_copies || 0,
      availableCopies: copiesRes.rows[0]?.available_copies || 0,
      currentlyIssued: copiesRes.rows[0]?.issued_copies || 0,
      reservedBooks: resRes.rows[0]?.reserved_books || 0,
      overdueBooks: loansRes.rows[0]?.overdue_books || 0,
      lostBooks: copiesRes.rows[0]?.lost_books || 0,
      damagedBooks: copiesRes.rows[0]?.damaged_books || 0,
      activeMembers: membersRes.rows[0]?.active_members || 0,
      outstandingFines: Number(finesRes.rows[0]?.outstanding_fines || 0),
    },
    categoryDistribution: catDistRes.rows,
    recentLoans: recentLoansRes.rows,
    overdueLoans: overdueRes.rows,
  });
});

// ==================== MASTER DIRECTORIES ====================

router.get('/categories', requirePermission('library.books.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM library_categories WHERE school_id = $1 ORDER BY name ASC`,
    [req.user.school_id]
  );
  res.json({ categories: r.rows });
});

router.post('/categories', requirePermission('library.categories.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ name: z.string().min(2).max(120), description: z.string().optional(), parentId: z.string().uuid().optional() });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_categories (school_id, name, parent_id, description)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (school_id, name) DO UPDATE SET description = EXCLUDED.description, is_active = TRUE
     RETURNING *`,
    [req.user.school_id, data.name.trim(), data.parentId || null, data.description || null]
  );
  res.status(201).json({ category: r.rows[0] });
});

router.get('/authors', requirePermission('library.books.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM library_authors WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ authors: r.rows });
});

router.post('/authors', requirePermission('library.authors.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ name: z.string().min(2).max(160), biography: z.string().optional(), country: z.string().optional() });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_authors (school_id, name, biography, country)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (school_id, name) DO UPDATE SET biography = EXCLUDED.biography
     RETURNING *`,
    [req.user.school_id, data.name.trim(), data.biography || null, data.country || null]
  );
  res.status(201).json({ author: r.rows[0] });
});

router.get('/publishers', requirePermission('library.books.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM library_publishers WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ publishers: r.rows });
});

router.post('/publishers', requirePermission('library.publishers.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ name: z.string().min(2).max(160), contactDetails: z.string().optional(), address: z.string().optional(), website: z.string().optional() });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_publishers (school_id, name, contact_details, address, website)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (school_id, name) DO UPDATE SET contact_details = EXCLUDED.contact_details
     RETURNING *`,
    [req.user.school_id, data.name.trim(), data.contactDetails || null, data.address || null, data.website || null]
  );
  res.status(201).json({ publisher: r.rows[0] });
});

router.get('/suppliers', requirePermission('library.books.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM library_suppliers WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ suppliers: r.rows });
});

router.post('/suppliers', requirePermission('library.suppliers.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(160),
    contactPerson: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    gstin: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_suppliers (school_id, name, contact_person, phone, email, address, gstin)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (school_id, name) DO UPDATE SET phone = EXCLUDED.phone
     RETURNING *`,
    [
      req.user.school_id,
      data.name.trim(),
      data.contactPerson || null,
      data.phone || null,
      data.email || null,
      data.address || null,
      data.gstin || null,
    ]
  );
  res.status(201).json({ supplier: r.rows[0] });
});

// ==================== BOOKS CATALOG ====================

router.get('/books', requirePermission('library.books.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const search = String(req.query.search || '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId || '').trim();

  const params = [schoolId];
  let where = `b.school_id = $1`;
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(b.title) LIKE $${params.length} OR LOWER(COALESCE(b.isbn13,'')) LIKE $${params.length} OR LOWER(COALESCE(b.isbn10,'')) LIKE $${params.length} OR LOWER(COALESCE(a.name,'')) LIKE $${params.length})`;
  }
  if (categoryId) {
    params.push(categoryId);
    where += ` AND b.category_id = $${params.length}`;
  }

  const r = await query(
    `SELECT b.*,
            c.name AS category_name,
            a.name AS author_name,
            p.name AS publisher_name,
            COUNT(cp.id)::int AS total_copies,
            COUNT(cp.id) FILTER (WHERE cp.availability_status = 'AVAILABLE')::int AS available_copies
     FROM library_books b
     LEFT JOIN library_categories c ON c.id = b.category_id
     LEFT JOIN library_authors a ON a.id = b.author_id
     LEFT JOIN library_publishers p ON p.id = b.publisher_id
     LEFT JOIN library_book_copies cp ON cp.book_id = b.id
     WHERE ${where}
     GROUP BY b.id, c.name, a.name, p.name
     ORDER BY b.created_at DESC
     LIMIT 200`,
    params
  );
  res.json({ books: r.rows });
});

router.post('/books', requirePermission('library.books.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(1).max(255),
    subtitle: z.string().optional(),
    isbn10: z.string().max(20).optional(),
    isbn13: z.string().max(25).optional(),
    accessionPrefix: z.string().max(30).optional(),
    categoryId: z.string().uuid().optional().or(z.literal('')),
    authorId: z.string().uuid().optional().or(z.literal('')),
    publisherId: z.string().uuid().optional().or(z.literal('')),
    publicationYear: z.coerce.number().int().min(1400).max(2100).optional(),
    edition: z.string().optional(),
    language: z.string().optional(),
    pages: z.coerce.number().int().positive().optional(),
    shelfLocation: z.string().optional(),
    rackNumber: z.string().optional(),
    purchasePrice: z.coerce.number().nonnegative().optional(),
    initialCopies: z.coerce.number().int().min(0).max(100).optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const schoolRes = await client.query(`SELECT code FROM schools WHERE id = $1`, [schoolId]);
    const schoolCode = schoolRes.rows[0]?.code || 'SCH';

    const bookRes = await client.query(
      `INSERT INTO library_books (
         school_id, title, subtitle, isbn10, isbn13, accession_prefix, category_id, author_id,
         publisher_id, publication_year, edition, language, pages, shelf_location, rack_number, purchase_price
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        schoolId,
        data.title.trim(),
        data.subtitle || null,
        data.isbn10 || null,
        data.isbn13 || null,
        data.accessionPrefix || 'LIB',
        data.categoryId || null,
        data.authorId || null,
        data.publisherId || null,
        data.publicationYear || null,
        data.edition || null,
        data.language || 'English',
        data.pages || null,
        data.shelfLocation || null,
        data.rackNumber || null,
        fromPaise(toPaise(data.purchasePrice || 0)),
      ]
    );
    const book = bookRes.rows[0];

    const createdCopies = [];
    const qty = Number(data.initialCopies || 0);
    for (let i = 1; i <= qty; i += 1) {
      const accession = await generateLibraryNumber(client, schoolId, 'ACCESSION', book.accession_prefix || 'LIB');
      const barcode = generateLibraryBarcodePayload({ schoolCode, accessionNumber: accession });
      const cpRes = await client.query(
        `INSERT INTO library_book_copies (
           school_id, book_id, accession_number, barcode, qr_payload, copy_number,
           shelf_location, rack_number, purchase_date, purchase_price
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE,$9)
         RETURNING *`,
        [
          schoolId,
          book.id,
          accession,
          barcode,
          barcode,
          i,
          book.shelf_location,
          book.rack_number,
          book.purchase_price || 0,
        ]
      );
      createdCopies.push(cpRes.rows[0]);
    }
    return { book, createdCopies };
  });

  res.status(201).json(result);
});

router.patch('/books/:id', requirePermission('library.books.update'), async (req, res) => {
  await ensureDatabaseReady();
  const { title, shelfLocation, rackNumber, status, edition, language } = req.body;
  const r = await query(
    `UPDATE library_books
     SET title = COALESCE($1, title),
         shelf_location = COALESCE($2, shelf_location),
         rack_number = COALESCE($3, rack_number),
         status = COALESCE($4, status),
         edition = COALESCE($5, edition),
         language = COALESCE($6, language),
         updated_at = NOW()
     WHERE id = $7 AND school_id = $8
     RETURNING *`,
    [title || null, shelfLocation || null, rackNumber || null, status || null, edition || null, language || null, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Book not found' });
  res.json({ book: r.rows[0] });
});

// ==================== PHYSICAL COPIES & BARCODES ====================

router.get('/copies', requirePermission('library.inventory.view'), async (req, res) => {
  await ensureDatabaseReady();
  const bookId = String(req.query.bookId || '').trim();
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  const params = [req.user.school_id];
  let where = `c.school_id = $1`;
  if (bookId) {
    params.push(bookId);
    where += ` AND c.book_id = $${params.length}`;
  }
  if (status) {
    params.push(status);
    where += ` AND c.availability_status = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(c.accession_number) LIKE $${params.length} OR LOWER(c.barcode) LIKE $${params.length} OR LOWER(b.title) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT c.*, b.title AS book_title, b.isbn13
     FROM library_book_copies c
     JOIN library_books b ON b.id = c.book_id
     WHERE ${where}
     ORDER BY c.created_at DESC
     LIMIT 300`,
    params
  );
  res.json({ copies: r.rows });
});

router.get('/copies/scan/:code', requirePermission('library.inventory.view'), async (req, res) => {
  await ensureDatabaseReady();
  const code = String(req.params.code || '').trim();
  const r = await query(
    `SELECT c.*, b.title AS book_title, b.isbn13,
            l.id AS active_loan_id, l.issue_number, l.due_date, l.member_id, m.full_name AS borrower_name, m.member_number
     FROM library_book_copies c
     JOIN library_books b ON b.id = c.book_id
     LEFT JOIN library_loans l ON l.copy_id = c.id AND l.status = 'ISSUED'
     LEFT JOIN library_members m ON m.id = l.member_id
     WHERE c.school_id = $1 AND (c.accession_number = $2 OR c.barcode = $2 OR c.qr_payload = $2)
     LIMIT 1`,
    [req.user.school_id, code]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Copy not found in this school library' });
  res.json({ copy: r.rows[0] });
});

router.post('/copies/bulk', requirePermission('library.inventory.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    bookId: z.string().uuid(),
    quantity: z.coerce.number().int().min(1).max(100),
    shelfLocation: z.string().optional(),
    rackNumber: z.string().optional(),
    fundingSource: z.string().optional(),
    purchasePrice: z.coerce.number().nonnegative().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const copies = await withTransaction(async (client) => {
    const bookRes = await client.query(`SELECT * FROM library_books WHERE id = $1 AND school_id = $2`, [data.bookId, schoolId]);
    if (bookRes.rows.length === 0) throw Object.assign(new Error('Book not found'), { status: 404 });
    const book = bookRes.rows[0];

    const schoolRes = await client.query(`SELECT code FROM schools WHERE id = $1`, [schoolId]);
    const schoolCode = schoolRes.rows[0]?.code || 'SCH';

    const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM library_book_copies WHERE book_id = $1 AND school_id = $2`, [
      book.id,
      schoolId,
    ]);
    let nextCopyNum = (countRes.rows[0]?.cnt || 0) + 1;

    const inserted = [];
    for (let i = 0; i < data.quantity; i += 1) {
      const accession = await generateLibraryNumber(client, schoolId, 'ACCESSION', book.accession_prefix || 'LIB');
      const barcode = generateLibraryBarcodePayload({ schoolCode, accessionNumber: accession });
      const cpRes = await client.query(
        `INSERT INTO library_book_copies (
           school_id, book_id, accession_number, barcode, qr_payload, copy_number,
           shelf_location, rack_number, purchase_date, purchase_price, funding_source
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE,$9,$10)
         RETURNING *`,
        [
          schoolId,
          book.id,
          accession,
          barcode,
          barcode,
          nextCopyNum,
          data.shelfLocation || book.shelf_location,
          data.rackNumber || book.rack_number,
          fromPaise(toPaise(data.purchasePrice ?? book.purchase_price ?? 0)),
          data.fundingSource || 'SCHOOL_BUDGET',
        ]
      );
      inserted.push(cpRes.rows[0]);
      nextCopyNum += 1;
    }
    return inserted;
  });

  res.status(201).json({ copies });
});

// ==================== MEMBERS & POLICIES ====================

router.get('/members', requirePermission('library.members.view'), async (req, res) => {
  await ensureDatabaseReady();
  const search = String(req.query.search || '').trim().toLowerCase();
  const params = [req.user.school_id];
  let where = `m.school_id = $1`;
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(m.full_name) LIKE $${params.length} OR LOWER(m.member_number) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT m.*,
            COUNT(l.id) FILTER (WHERE l.status = 'ISSUED')::int AS active_loans_count,
            COALESCE(SUM(f.amount - f.paid_amount - f.waived_amount) FILTER (WHERE f.status = 'PENDING'), 0)::numeric(12,2) AS outstanding_fines
     FROM library_members m
     LEFT JOIN library_loans l ON l.member_id = m.id
     LEFT JOIN library_fines f ON f.member_id = m.id
     WHERE ${where}
     GROUP BY m.id
     ORDER BY m.created_at DESC
     LIMIT 200`,
    params
  );
  res.json({ members: r.rows });
});

router.post('/members', requirePermission('library.members.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    memberType: z.enum(['STUDENT', 'TEACHER', 'STAFF', 'OTHER']),
    studentId: z.string().uuid().optional().or(z.literal('')),
    employeeId: z.string().uuid().optional().or(z.literal('')),
    fullName: z.string().min(2).max(160),
    classSectionLabel: z.string().optional(),
    departmentLabel: z.string().optional(),
    contactPhone: z.string().optional(),
    contactEmail: z.string().optional(),
    expiryDate: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const member = await withTransaction(async (client) => {
    const memberNumber = await generateLibraryNumber(client, schoolId, 'MEMBER', 'MEM');
    const r = await client.query(
      `INSERT INTO library_members (
         school_id, member_number, member_type, student_id, employee_id, full_name,
         class_section_label, department_label, contact_phone, contact_email, expiry_date
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        schoolId,
        memberNumber,
        data.memberType,
        data.studentId || null,
        data.employeeId || null,
        data.fullName.trim(),
        data.classSectionLabel || null,
        data.departmentLabel || null,
        data.contactPhone || null,
        data.contactEmail || null,
        data.expiryDate || null,
      ]
    );
    return r.rows[0];
  });
  res.status(201).json({ member });
});

router.post('/members/auto-sync-students', requirePermission('library.members.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const syncedCount = await withTransaction(async (client) => {
    const studentsRes = await client.query(
      `SELECT s.id, s.first_name, s.last_name, s.admission_number
       FROM students s
       WHERE s.school_id = $1 AND s.status = 'ACTIVE'
         AND NOT EXISTS (SELECT 1 FROM library_members m WHERE m.school_id = $1 AND m.student_id = s.id)`,
      [schoolId]
    );
    for (const st of studentsRes.rows) {
      const memNo = await generateLibraryNumber(client, schoolId, 'MEMBER', 'MEM');
      await client.query(
        `INSERT INTO library_members (school_id, member_number, member_type, student_id, full_name)
         VALUES ($1, $2, 'STUDENT', $3, $4)`,
        [schoolId, memNo, st.id, `${st.first_name || ''} ${st.last_name || ''}`.trim() || st.admission_number]
      );
    }
    return studentsRes.rows.length;
  });

  res.json({ syncedCount });
});

router.get('/policies', requirePermission('library.policies.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const policies = await withTransaction(async (client) => {
    return {
      STUDENT: await getMemberPolicy(client, schoolId, 'STUDENT'),
      TEACHER: await getMemberPolicy(client, schoolId, 'TEACHER'),
      STAFF: await getMemberPolicy(client, schoolId, 'STAFF'),
    };
  });
  res.json({ policies });
});

router.put('/policies', requirePermission('library.policies.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    memberType: z.enum(['STUDENT', 'TEACHER', 'STAFF']),
    maxBooks: z.coerce.number().int().min(1).max(50),
    maxReservations: z.coerce.number().int().min(0).max(20),
    issueDays: z.coerce.number().int().min(1).max(365),
    maxRenewals: z.coerce.number().int().min(0).max(10),
    graceDays: z.coerce.number().int().min(0).max(30),
    finePerDay: z.coerce.number().nonnegative(),
    maxFineCap: z.coerce.number().nonnegative(),
    reservationHoldDays: z.coerce.number().int().min(1).max(30).default(3),
    allowOverdueRenewal: z.boolean().default(false),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_policies (
       school_id, member_type, max_books, max_reservations, issue_days, max_renewals,
       grace_days, fine_per_day, max_fine_cap, reservation_hold_days, allow_overdue_renewal, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
     ON CONFLICT (school_id, member_type) DO UPDATE SET
       max_books = EXCLUDED.max_books,
       max_reservations = EXCLUDED.max_reservations,
       issue_days = EXCLUDED.issue_days,
       max_renewals = EXCLUDED.max_renewals,
       grace_days = EXCLUDED.grace_days,
       fine_per_day = EXCLUDED.fine_per_day,
       max_fine_cap = EXCLUDED.max_fine_cap,
       reservation_hold_days = EXCLUDED.reservation_hold_days,
       allow_overdue_renewal = EXCLUDED.allow_overdue_renewal,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      d.memberType,
      d.maxBooks,
      d.maxReservations,
      d.issueDays,
      d.maxRenewals,
      d.graceDays,
      fromPaise(toPaise(d.finePerDay)),
      fromPaise(toPaise(d.maxFineCap)),
      d.reservationHoldDays,
      d.allowOverdueRenewal,
    ]
  );
  res.json({ policy: r.rows[0] });
});

// ==================== ISSUE, RETURN, RENEWAL, LOST/DAMAGED ====================

router.get('/loans', requirePermission('library.issue.view'), async (req, res) => {
  await ensureDatabaseReady();
  const status = String(req.query.status || '').trim();
  const params = [req.user.school_id];
  let where = `l.school_id = $1`;
  if (status) {
    params.push(status);
    where += ` AND l.status = $${params.length}`;
  }
  const r = await query(
    `SELECT l.*, b.title AS book_title, c.accession_number, c.barcode,
            m.full_name AS member_name, m.member_number, m.member_type
     FROM library_loans l
     JOIN library_books b ON b.id = l.book_id
     JOIN library_book_copies c ON c.id = l.copy_id
     JOIN library_members m ON m.id = l.member_id
     WHERE ${where}
     ORDER BY l.created_at DESC
     LIMIT 200`,
    params
  );
  res.json({ loans: r.rows });
});

router.post('/issue', requirePermission('library.issue.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    memberId: z.string().uuid(),
    copyId: z.string().uuid(),
    remarks: z.string().optional(),
    idempotencyKey: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    if (data.idempotencyKey) {
      const existing = await client.query(
        `SELECT * FROM library_loans WHERE school_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [schoolId, data.idempotencyKey]
      );
      if (existing.rows.length > 0) return { alreadyProcessed: true, loan: existing.rows[0] };
    }

    const memRes = await client.query(`SELECT * FROM library_members WHERE id = $1 AND school_id = $2`, [data.memberId, schoolId]);
    if (memRes.rows.length === 0) throw Object.assign(new Error('Library member not found'), { status: 404 });
    const member = memRes.rows[0];

    const copyRes = await client.query(
      `SELECT * FROM library_book_copies WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [data.copyId, schoolId]
    );
    if (copyRes.rows.length === 0) throw Object.assign(new Error('Book copy not found'), { status: 404 });
    const copy = copyRes.rows[0];

    if (!['AVAILABLE', 'RESERVED'].includes(copy.availability_status)) {
      throw Object.assign(new Error(`Copy is currently ${copy.availability_status}`), { status: 409 });
    }

    const policy = await getMemberPolicy(client, schoolId, member.member_type);
    const activeLoansRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM library_loans WHERE school_id = $1 AND member_id = $2 AND status = 'ISSUED'`,
      [schoolId, member.id]
    );
    const borrowCheck = canMemberBorrow({
      activeLoansCount: activeLoansRes.rows[0].cnt,
      maxBooks: policy.maxBooks,
      membershipStatus: member.status,
    });
    if (!borrowCheck.allowed) throw Object.assign(new Error(borrowCheck.reason), { status: 400 });

    // Check reservation priority if RESERVED
    const holdRes = await client.query(
      `SELECT * FROM library_reservations
       WHERE school_id = $1 AND book_id = $2 AND status = 'READY_FOR_PICKUP'
       ORDER BY queue_position ASC LIMIT 1`,
      [schoolId, copy.book_id]
    );
    if (holdRes.rows.length > 0 && holdRes.rows[0].member_id !== member.id) {
      throw Object.assign(new Error('This title is currently held for another reserving member'), { status: 409 });
    }
    if (holdRes.rows.length > 0 && holdRes.rows[0].member_id === member.id) {
      await client.query(`UPDATE library_reservations SET status = 'FULFILLED', updated_at = NOW() WHERE id = $1`, [
        holdRes.rows[0].id,
      ]);
    }

    const issueDate = new Date().toISOString().slice(0, 10);
    const dueDate = calculateDueDate({ issueDate, issueDays: policy.issueDays });
    const issueNumber = await generateLibraryNumber(client, schoolId, 'ISSUE', 'ISS');

    const loanRes = await client.query(
      `INSERT INTO library_loans (
         school_id, issue_number, member_id, book_id, copy_id, issue_date, due_date,
         status, policy_snapshot, remarks, issued_by, idempotency_key
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'ISSUED',$8,$9,$10,$11)
       RETURNING *`,
      [
        schoolId,
        issueNumber,
        member.id,
        copy.book_id,
        copy.id,
        issueDate,
        dueDate,
        JSON.stringify(policy),
        data.remarks || null,
        req.user.id,
        data.idempotencyKey || null,
      ]
    );

    await client.query(`UPDATE library_book_copies SET availability_status = 'ISSUED', updated_at = NOW() WHERE id = $1`, [
      copy.id,
    ]);
    await client.query(
      `INSERT INTO library_copy_status_history (school_id, copy_id, previous_status, new_status, reason, changed_by)
       VALUES ($1,$2,$3,'ISSUED',$4,$5)`,
      [schoolId, copy.id, copy.availability_status, `Issued (${issueNumber})`, req.user.id]
    );

    return { alreadyProcessed: false, loan: loanRes.rows[0] };
  });

  res.status(201).json(result);
});

router.post('/returns', requirePermission('library.return.process'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    loanId: z.string().uuid().optional(),
    accessionOrBarcode: z.string().optional(),
    returnCondition: z.enum(['GOOD', 'MINOR_WEAR', 'DAMAGED', 'LOST', 'REQUIRES_INSPECTION']).default('GOOD'),
    remarks: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    let loanRes;
    if (data.loanId) {
      loanRes = await client.query(`SELECT * FROM library_loans WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
        data.loanId,
        schoolId,
      ]);
    } else if (data.accessionOrBarcode) {
      loanRes = await client.query(
        `SELECT l.* FROM library_loans l
         JOIN library_book_copies c ON c.id = l.copy_id
         WHERE l.school_id = $1 AND l.status = 'ISSUED' AND (c.accession_number = $2 OR c.barcode = $2)
         LIMIT 1 FOR UPDATE OF l`,
        [schoolId, data.accessionOrBarcode.trim()]
      );
    } else {
      throw Object.assign(new Error('loanId or accessionOrBarcode is required'), { status: 400 });
    }

    if (loanRes.rows.length === 0) throw Object.assign(new Error('Active loan not found'), { status: 404 });
    const loan = loanRes.rows[0];
    if (loan.status === 'RETURNED') return { alreadyReturned: true, loan, fine: null };

    const policy = loan.policy_snapshot || DEFAULT_POLICIES.STUDENT;
    const returnDate = new Date().toISOString().slice(0, 10);
    const { overdueDays, finePaise } = calculateLibraryFinePaise({
      dueDate: loan.due_date,
      returnDate,
      graceDays: policy.graceDays ?? 2,
      finePerDay: policy.finePerDay ?? 5,
      maxFineCap: policy.maxFineCap ?? 200,
    });

    const newLoanStatus = data.returnCondition === 'LOST' ? 'LOST' : 'RETURNED';
    const updatedLoan = await client.query(
      `UPDATE library_loans
       SET status = $1, returned_at = NOW(), return_condition = $2, returned_by = $3,
           remarks = COALESCE($4, remarks), updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [newLoanStatus, data.returnCondition, req.user.id, data.remarks || null, loan.id]
    );

    let newCopyAvail = 'AVAILABLE';
    let newCopyCond = data.returnCondition;
    if (data.returnCondition === 'DAMAGED') newCopyAvail = 'DAMAGED';
    else if (data.returnCondition === 'LOST') newCopyAvail = 'LOST';
    else if (data.returnCondition === 'REQUIRES_INSPECTION') newCopyAvail = 'UNDER_MAINTENANCE';

    // Promote waiting reservation if copy is available
    if (newCopyAvail === 'AVAILABLE') {
      const nextRes = await client.query(
        `SELECT * FROM library_reservations
         WHERE school_id = $1 AND book_id = $2 AND status = 'WAITING'
         ORDER BY queue_position ASC, created_at ASC LIMIT 1 FOR UPDATE`,
        [schoolId, loan.book_id]
      );
      if (nextRes.rows.length > 0) {
        const holdDays = Number(policy.reservationHoldDays || 3);
        await client.query(
          `UPDATE library_reservations
           SET status = 'READY_FOR_PICKUP', copy_id = $1,
               hold_expires_at = NOW() + ($2 || ' days')::interval, updated_at = NOW()
           WHERE id = $3`,
          [loan.copy_id, String(holdDays), nextRes.rows[0].id]
        );
        newCopyAvail = 'RESERVED';
      }
    }

    await client.query(
      `UPDATE library_book_copies
       SET availability_status = $1, condition_status = $2, updated_at = NOW()
       WHERE id = $3`,
      [newCopyAvail, newCopyCond, loan.copy_id]
    );

    let createdFine = null;
    if (finePaise > 0) {
      const fineRes = await client.query(
        `INSERT INTO library_fines (school_id, loan_id, member_id, fine_type, overdue_days, amount, status)
         VALUES ($1,$2,$3,'OVERDUE',$4,$5,'PENDING')
         RETURNING *`,
        [schoolId, loan.id, loan.member_id, overdueDays, fromPaise(finePaise)]
      );
      createdFine = fineRes.rows[0];
    }

    return { alreadyReturned: false, loan: updatedLoan.rows[0], fine: createdFine };
  });

  res.json(result);
});

router.post('/renewals', requirePermission('library.renewal.process'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ loanId: z.string().uuid(), reason: z.string().optional() });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const loanRes = await client.query(`SELECT * FROM library_loans WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      data.loanId,
      schoolId,
    ]);
    if (loanRes.rows.length === 0) throw Object.assign(new Error('Loan not found'), { status: 404 });
    const loan = loanRes.rows[0];
    if (loan.status !== 'ISSUED') throw Object.assign(new Error('Only active loans can be renewed'), { status: 400 });

    const policy = loan.policy_snapshot || DEFAULT_POLICIES.STUDENT;
    const blockingRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM library_reservations WHERE school_id = $1 AND book_id = $2 AND status IN ('WAITING', 'READY_FOR_PICKUP')`,
      [schoolId, loan.book_id]
    );
    const today = new Date().toISOString().slice(0, 10);
    const isOverdue = String(loan.due_date).slice(0, 10) < today;

    const check = canRenewLoan({
      renewalCount: loan.renewal_count,
      maxRenewals: policy.maxRenewals ?? 2,
      hasBlockingReservation: blockingRes.rows[0].cnt > 0,
      isOverdue,
      allowOverdueRenewal: Boolean(policy.allowOverdueRenewal),
    });
    if (!check.allowed) throw Object.assign(new Error(check.reason), { status: 400 });

    const newDueDate = calculateDueDate({ issueDate: today, issueDays: policy.issueDays || 14 });
    const nextCount = Number(loan.renewal_count || 0) + 1;

    await client.query(
      `INSERT INTO library_loan_renewals (school_id, loan_id, previous_due_date, new_due_date, renewal_number, reason, renewed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [schoolId, loan.id, loan.due_date, newDueDate, nextCount, data.reason || null, req.user.id]
    );

    const updated = await client.query(
      `UPDATE library_loans SET due_date = $1, renewal_count = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [newDueDate, nextCount, loan.id]
    );
    return { loan: updated.rows[0] };
  });

  res.json(result);
});

// ==================== RESERVATIONS ====================

router.get('/reservations', requirePermission('library.reservations.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT r.*, b.title AS book_title, m.full_name AS member_name, m.member_number
     FROM library_reservations r
     JOIN library_books b ON b.id = r.book_id
     JOIN library_members m ON m.id = r.member_id
     WHERE r.school_id = $1
     ORDER BY r.created_at DESC
     LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ reservations: r.rows });
});

router.post('/reservations', requirePermission('library.reservations.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ bookId: z.string().uuid(), memberId: z.string().uuid(), remarks: z.string().optional() });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const reservation = await withTransaction(async (client) => {
    const dup = await client.query(
      `SELECT id FROM library_reservations WHERE school_id = $1 AND book_id = $2 AND member_id = $3 AND status IN ('WAITING','READY_FOR_PICKUP')`,
      [schoolId, data.bookId, data.memberId]
    );
    if (dup.rows.length > 0) throw Object.assign(new Error('Member already has an active reservation for this title'), { status: 409 });

    const qRes = await client.query(
      `SELECT COALESCE(MAX(queue_position), 0)::int + 1 AS next_pos
       FROM library_reservations WHERE school_id = $1 AND book_id = $2 AND status IN ('WAITING','READY_FOR_PICKUP')`,
      [schoolId, data.bookId]
    );
    const ins = await client.query(
      `INSERT INTO library_reservations (school_id, book_id, member_id, queue_position, status, remarks)
       VALUES ($1,$2,$3,$4,'WAITING',$5)
       RETURNING *`,
      [schoolId, data.bookId, data.memberId, qRes.rows[0].next_pos, data.remarks || null]
    );
    return ins.rows[0];
  });
  res.status(201).json({ reservation });
});

router.patch('/reservations/:id/cancel', requirePermission('library.reservations.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE library_reservations SET status = 'CANCELLED', updated_at = NOW()
     WHERE id = $1 AND school_id = $2 AND status IN ('WAITING','READY_FOR_PICKUP')
     RETURNING *`,
    [req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Active reservation not found' });
  res.json({ reservation: r.rows[0] });
});

// ==================== FINES & WAIVERS ====================

router.get('/fines', requirePermission('library.fines.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT f.*, m.full_name AS member_name, m.member_number, l.issue_number, b.title AS book_title
     FROM library_fines f
     JOIN library_members m ON m.id = f.member_id
     LEFT JOIN library_loans l ON l.id = f.loan_id
     LEFT JOIN library_books b ON b.id = l.book_id
     WHERE f.school_id = $1
     ORDER BY f.created_at DESC
     LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ fines: r.rows });
});

router.post('/fines/:id/pay', requirePermission('library.fines.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ paymentMode: z.string().default('CASH'), referenceNo: z.string().optional() });
  const data = schema.parse(req.body);

  const r = await query(
    `UPDATE library_fines
     SET paid_amount = amount - waived_amount,
         status = 'PAID',
         paid_at = NOW(),
         payment_mode = $1,
         reference_no = $2
     WHERE id = $3 AND school_id = $4 AND status = 'PENDING'
     RETURNING *`,
    [data.paymentMode, data.referenceNo || null, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Pending fine not found' });
  res.json({ fine: r.rows[0] });
});

router.post('/fines/:id/waive', requirePermission('library.fines.waive'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ waiverReason: z.string().min(3) });
  const data = schema.parse(req.body);

  const r = await query(
    `UPDATE library_fines
     SET waived_amount = amount - paid_amount,
         status = 'WAIVED',
         waiver_reason = $1,
         waived_by = $2
     WHERE id = $3 AND school_id = $4 AND status = 'PENDING'
     RETURNING *`,
    [data.waiverReason.trim(), req.user.id, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Pending fine not found' });
  res.json({ fine: r.rows[0] });
});

// ==================== ACQUISITIONS & STOCK AUDITS ====================

router.get('/acquisitions', requirePermission('library.acquisitions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT a.*, s.name AS supplier_name
     FROM library_acquisitions a
     LEFT JOIN library_suppliers s ON s.id = a.supplier_id
     WHERE a.school_id = $1
     ORDER BY a.created_at DESC LIMIT 100`,
    [req.user.school_id]
  );
  res.json({ acquisitions: r.rows });
});

router.post('/acquisitions', requirePermission('library.acquisitions.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    supplierId: z.string().uuid().optional().or(z.literal('')),
    acquisitionType: z.enum(['PURCHASE', 'DONATION', 'GRANT']).default('PURCHASE'),
    invoiceReference: z.string().optional(),
    remarks: z.string().optional(),
    items: z
      .array(
        z.object({
          bookId: z.string().uuid(),
          orderedQty: z.coerce.number().int().min(1),
          unitPrice: z.coerce.number().nonnegative().default(0),
        })
      )
      .min(1),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const acq = await withTransaction(async (client) => {
    const purchaseNumber = await generateLibraryNumber(client, schoolId, 'ACQ', 'ACQ');
    const totalPaise = data.items.reduce((sum, it) => sum + toPaise(it.unitPrice) * it.orderedQty, 0);
    const ins = await client.query(
      `INSERT INTO library_acquisitions (school_id, purchase_number, supplier_id, acquisition_type, invoice_reference, total_amount, remarks, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        schoolId,
        purchaseNumber,
        data.supplierId || null,
        data.acquisitionType,
        data.invoiceReference || null,
        fromPaise(totalPaise),
        data.remarks || null,
        req.user.id,
      ]
    );
    for (const it of data.items) {
      await client.query(
        `INSERT INTO library_acquisition_items (school_id, acquisition_id, book_id, ordered_qty, unit_price)
         VALUES ($1,$2,$3,$4,$5)`,
        [schoolId, ins.rows[0].id, it.bookId, it.orderedQty, fromPaise(toPaise(it.unitPrice))]
      );
    }
    return ins.rows[0];
  });
  res.status(201).json({ acquisition: acq });
});

router.get('/stock-audits', requirePermission('library.stock-audit.create'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM library_stock_audits WHERE school_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [req.user.school_id]
  );
  res.json({ audits: r.rows });
});

router.post('/stock-audits', requirePermission('library.stock-audit.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ title: z.string().min(2).max(180), scopeType: z.string().default('FULL_LIBRARY'), notes: z.string().optional() });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const audit = await withTransaction(async (client) => {
    const auditNumber = await generateLibraryNumber(client, schoolId, 'AUDIT', 'AUD');
    const expRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM library_book_copies WHERE school_id = $1 AND availability_status NOT IN ('LOST','WRITTEN_OFF','ARCHIVED')`,
      [schoolId]
    );
    const ins = await client.query(
      `INSERT INTO library_stock_audits (school_id, audit_number, title, scope_type, expected_count, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [schoolId, auditNumber, data.title.trim(), data.scopeType, expRes.rows[0].cnt, data.notes || null, req.user.id]
    );
    return ins.rows[0];
  });
  res.status(201).json({ audit });
});

router.post('/stock-audits/:id/approve', requirePermission('library.stock-audit.approve'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE library_stock_audits SET status = 'APPROVED', approved_by = $1, approved_at = NOW()
     WHERE id = $2 AND school_id = $3 AND status = 'IN_PROGRESS'
     RETURNING *`,
    [req.user.id, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'In-progress stock audit not found' });
  res.json({ audit: r.rows[0] });
});

// ==================== DIGITAL LIBRARY ====================

router.get('/digital-resources', requirePermission('library.digital.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT r.*, COUNT(l.id)::int AS access_count
     FROM library_digital_resources r
     LEFT JOIN library_access_logs l ON l.resource_id = r.id
     WHERE r.school_id = $1 AND r.status = 'ACTIVE'
     GROUP BY r.id
     ORDER BY r.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ resources: r.rows });
});

router.post('/digital-resources', requirePermission('library.digital.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(2).max(255),
    authorName: z.string().optional(),
    resourceType: z.enum(['PDF', 'EBOOK', 'AUDIO', 'DOCUMENT', 'LINK']).default('PDF'),
    description: z.string().optional(),
    resourceUrl: z.string().min(4),
    accessScope: z.enum(['ALL_MEMBERS', 'STUDENTS_ONLY', 'STAFF_ONLY']).default('ALL_MEMBERS'),
    isDownloadable: z.boolean().default(false),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO library_digital_resources (
       school_id, title, author_name, resource_type, description, resource_url, access_scope, is_downloadable, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      req.user.school_id,
      d.title.trim(),
      d.authorName || null,
      d.resourceType,
      d.description || null,
      d.resourceUrl.trim(),
      d.accessScope,
      d.isDownloadable,
      req.user.id,
    ]
  );
  res.status(201).json({ resource: r.rows[0] });
});

router.post('/digital-resources/:id/access', requirePermission('library.digital.view'), async (req, res) => {
  await ensureDatabaseReady();
  const resCheck = await query(
    `SELECT * FROM library_digital_resources WHERE id = $1 AND school_id = $2 AND status = 'ACTIVE'`,
    [req.params.id, req.user.school_id]
  );
  if (resCheck.rows.length === 0) return res.status(404).json({ message: 'Digital resource not found' });
  const resource = resCheck.rows[0];
  const accessType = req.body.accessType === 'DOWNLOAD' && resource.is_downloadable ? 'DOWNLOAD' : 'VIEW';
  await query(
    `INSERT INTO library_access_logs (school_id, resource_id, user_id, access_type) VALUES ($1,$2,$3,$4)`,
    [req.user.school_id, resource.id, req.user.id, accessType]
  );
  res.json({ resourceUrl: resource.resource_url, accessType, isDownloadable: resource.is_downloadable });
});

module.exports = router;

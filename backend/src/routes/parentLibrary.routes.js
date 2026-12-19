const express = require('express');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/children/:studentId/summary', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const studentId = req.params.studentId;

  if (!schoolId) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }

  // Verify guardian link unless user is school admin/staff
  const roleSlug = String(req.user.role_slug || '').toLowerCase();
  if (roleSlug === 'parent') {
    const linkRes = await query(
      `SELECT 1
       FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE sg.student_id = $1 AND g.school_id = $2 AND g.user_id = $3
       LIMIT 1`,
      [studentId, schoolId, req.user.id]
    );
    if (linkRes.rows.length === 0) {
      return res.status(403).json({ message: 'Not authorized to view this student library profile' });
    }
  }

  const memRes = await query(
    `SELECT * FROM library_members WHERE school_id = $1 AND student_id = $2 LIMIT 1`,
    [schoolId, studentId]
  );
  if (memRes.rows.length === 0) {
    return res.json({ member: null, activeLoans: [], reservations: [], fines: [] });
  }

  const member = memRes.rows[0];
  const [loansRes, resRes, finesRes] = await Promise.all([
    query(
      `SELECT l.*, b.title AS book_title, c.accession_number
       FROM library_loans l
       JOIN library_books b ON b.id = l.book_id
       JOIN library_book_copies c ON c.id = l.copy_id
       WHERE l.school_id = $1 AND l.member_id = $2
       ORDER BY l.created_at DESC LIMIT 50`,
      [schoolId, member.id]
    ),
    query(
      `SELECT r.*, b.title AS book_title
       FROM library_reservations r
       JOIN library_books b ON b.id = r.book_id
       WHERE r.school_id = $1 AND r.member_id = $2 AND r.status IN ('WAITING','READY_FOR_PICKUP')`,
      [schoolId, member.id]
    ),
    query(
      `SELECT * FROM library_fines WHERE school_id = $1 AND member_id = $2 ORDER BY created_at DESC LIMIT 50`,
      [schoolId, member.id]
    ),
  ]);

  return res.json({
    member,
    activeLoans: loansRes.rows,
    reservations: resRes.rows,
    fines: finesRes.rows,
  });
});

module.exports = router;

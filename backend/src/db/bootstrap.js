const migrate = require('./migrate');
const seed = require('./seed');
const { query } = require('../config/db');

let bootstrapPromise = null;

async function ensureDatabaseReady() {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    try {
      await query(`SELECT otp_hash FROM otp_verifications LIMIT 1`);
      await query(`SELECT 1 FROM refresh_tokens LIMIT 1`);
      await query(`SELECT admission_start_date FROM academic_sessions LIMIT 1`);
      await query(`SELECT 1 FROM activity_logs LIMIT 1`);
      await query(`SELECT 1 FROM school_contacts LIMIT 1`);
      await query(`SELECT official_name FROM schools LIMIT 1`);
      await query(`SELECT 1 FROM class_sections LIMIT 1`);
      await query(`SELECT display_order FROM classes LIMIT 1`);
      await query(`SELECT 1 FROM subjects LIMIT 1`);
      await query(`SELECT 1 FROM subject_teacher_assignments LIMIT 1`);
      await query(`SELECT 1 FROM departments LIMIT 1`);
      await query(`SELECT 1 FROM department_responsibilities LIMIT 1`);
      await query(`SELECT 1 FROM employees LIMIT 1`);
      await query(`SELECT 1 FROM employee_documents LIMIT 1`);
      await query(`SELECT 1 FROM designation_grades LIMIT 1`);
      await query(`SELECT reporting_designation_id FROM designations LIMIT 1`);
      await query(`SELECT 1 FROM school_holidays LIMIT 1`);
      await query(`SELECT 1 FROM school_timings LIMIT 1`);
      await query(`SELECT 1 FROM school_settings LIMIT 1`);
      await query(`SELECT 1 FROM school_setting_history LIMIT 1`);
      await query(`SELECT 1 FROM admission_campaigns LIMIT 1`);
      await query(`SELECT 1 FROM admission_applications LIMIT 1`);
      await query(`SELECT 1 FROM student_enrollments LIMIT 1`);
      await query(`SELECT 1 FROM student_addresses LIMIT 1`);
      await query(`SELECT 1 FROM student_documents LIMIT 1`);
      await query(`SELECT 1 FROM student_status_history LIMIT 1`);
      await query(`SELECT 1 FROM student_import_jobs LIMIT 1`);
      await query(`SELECT 1 FROM guardian_invitations LIMIT 1`);
      await query(`SELECT 1 FROM authorized_pickups LIMIT 1`);
      await query(`SELECT 1 FROM employee_tasks LIMIT 1`);
      await query(`SELECT 1 FROM employee_workspace_preferences LIMIT 1`);
      await query(`SELECT 1 FROM timetable_periods LIMIT 1`);
      await query(`SELECT 1 FROM timetables LIMIT 1`);
      await query(`SELECT 1 FROM timetable_entries LIMIT 1`);
      await query(`SELECT 1 FROM attendance_sessions LIMIT 1`);
      await query(`SELECT 1 FROM student_attendance LIMIT 1`);
      await query(`SELECT 1 FROM student_leave_requests LIMIT 1`);
      await query(`SELECT 1 FROM academic_assignments LIMIT 1`);
      await query(`SELECT 1 FROM assignment_submissions LIMIT 1`);
      await query(`SELECT 1 FROM assignment_missed_work LIMIT 1`);
      await query(`SELECT 1 FROM grading_schemes LIMIT 1`);
      await query(`SELECT 1 FROM examinations LIMIT 1`);
      await query(`SELECT 1 FROM student_overall_results LIMIT 1`);
      await query(`SELECT 1 FROM fee_heads LIMIT 1`);
      await query(`SELECT 1 FROM fee_invoices LIMIT 1`);
      await query(`SELECT 1 FROM fee_payment_transactions LIMIT 1`);
      await query(`SELECT 1 FROM cashier_sessions LIMIT 1`);
      await query(`SELECT 1 FROM library_books LIMIT 1`);
      await query(`SELECT 1 FROM library_book_copies LIMIT 1`);
      await query(`SELECT 1 FROM library_loans LIMIT 1`);
      await query(`SELECT 1 FROM transport_vehicles LIMIT 1`);
      await query(`SELECT 1 FROM transport_routes LIMIT 1`);
      await query(`SELECT 1 FROM transport_trips LIMIT 1`);
      await query(`SELECT 1 FROM canteen_food_items LIMIT 1`);
      await query(`SELECT 1 FROM canteen_orders LIMIT 1`);
      await query(`SELECT 1 FROM canteen_members LIMIT 1`);
      await query(`SELECT 1 FROM complaint_cases LIMIT 1`);
      await query(`SELECT 1 FROM complaint_categories LIMIT 1`);
      await query(`SELECT 1 FROM notification_campaigns LIMIT 1`);
      await query(`SELECT 1 FROM notification_deliveries LIMIT 1`);
      await query(`SELECT 1 FROM hr_leave_applications LIMIT 1`);
      await query(`SELECT 1 FROM hr_payroll_runs LIMIT 1`);
      const roleCheck = await query(`SELECT COUNT(*)::int AS cnt FROM roles`);
      if (roleCheck.rows[0].cnt === 0) {
        await seed();
      }
    } catch {
      await migrate();
      await seed();
    }
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });

  return bootstrapPromise;
}

module.exports = { ensureDatabaseReady };

const express = require('express');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/:studentId/status', async (req, res) => {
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
    if (link.rows.length === 0) {
      return res.status(403).json({ message: 'Not authorized to view transport status for this student' });
    }
  }

  const allocRes = await query(
    `SELECT a.*, r.route_name, r.route_code, r.vehicle_id,
            v.registration_number, v.vehicle_name,
            ps.stop_name AS pickup_stop_name, ps.pickup_time,
            ds.stop_name AS drop_stop_name, ds.drop_time
     FROM student_transport_allocations a
     JOIN transport_routes r ON r.id = a.route_id
     LEFT JOIN transport_vehicles v ON v.id = r.vehicle_id
     LEFT JOIN transport_route_stops ps ON ps.id = a.pickup_stop_id
     LEFT JOIN transport_route_stops ds ON ds.id = a.drop_stop_id
     WHERE a.school_id = $1 AND a.student_id = $2 AND a.status = 'ACTIVE'
     LIMIT 1`,
    [schoolId, studentId]
  );
  if (allocRes.rows.length === 0) {
    return res.json({ allocation: null, todaysTrips: [], latestLocation: null });
  }

  const allocation = allocRes.rows[0];
  const [tripsRes, locRes] = await Promise.all([
    query(
      `SELECT t.id, t.trip_number, t.trip_type, t.status, t.actual_start_time, t.actual_end_time,
              att.status AS student_boarding_status, att.boarded_at, att.dropped_at
       FROM transport_trips t
       LEFT JOIN transport_student_attendance att ON att.trip_id = t.id AND att.student_id = $2
       WHERE t.school_id = $1 AND t.route_id = $3 AND t.trip_date = CURRENT_DATE
       ORDER BY t.created_at DESC`,
      [schoolId, studentId, allocation.route_id]
    ),
    allocation.vehicle_id
      ? query(
          `SELECT latitude, longitude, speed_kmh, recorded_at
           FROM transport_vehicle_locations
           WHERE school_id = $1 AND vehicle_id = $2 LIMIT 1`,
          [schoolId, allocation.vehicle_id]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  return res.json({
    allocation,
    todaysTrips: tripsRes.rows,
    latestLocation: locRes.rows[0] || null,
  });
});

module.exports = router;

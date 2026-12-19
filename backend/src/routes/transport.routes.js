const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  checkAllocationCapacity,
  checkDriverEligibility,
  checkVehicleCompliance,
  fromPaise,
  generateTransportNumber,
  toPaise,
  validateBoardingTransition,
  validateCoordinates,
  validateVehicleCapacity,
} = require('../utils/transportEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

async function getSchoolTransportSettings(client, schoolId) {
  const r = await client.query(`SELECT * FROM transport_settings WHERE school_id = $1`, [schoolId]);
  if (r.rows.length > 0) return r.rows[0];
  return {
    require_valid_documents: true,
    require_conductor: false,
    allow_over_capacity: false,
    gps_tracking_enabled: false,
    notify_parents_on_boarding: true,
  };
}

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('transport.dashboard.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [vehRes, routeRes, allocRes, staffRes, tripRes, docRes, maintRes, routeDistRes, todayTripsRes, expiringDocsRes] =
    await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_vehicles,
           COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_vehicles,
           COUNT(*) FILTER (WHERE status = 'UNDER_MAINTENANCE')::int AS maintenance_vehicles
         FROM transport_vehicles WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT
           COUNT(*)::int AS total_routes,
           COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_routes
         FROM transport_routes WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS total_transport_students
         FROM student_transport_allocations WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT
           COUNT(*) FILTER (WHERE role_type = 'DRIVER' AND status = 'ACTIVE')::int AS drivers,
           COUNT(*) FILTER (WHERE role_type = 'CONDUCTOR' AND status = 'ACTIVE')::int AS conductors
         FROM transport_staff_profiles WHERE school_id = $1`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*)::int AS todays_trips FROM transport_trips WHERE school_id = $1 AND trip_date = CURRENT_DATE`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*)::int AS pending_docs
         FROM transport_vehicle_documents
         WHERE school_id = $1 AND (verification_status = 'PENDING' OR expiry_date < CURRENT_DATE)`,
        [schoolId]
      ),
      query(
        `SELECT COUNT(*)::int AS overdue_maintenance
         FROM transport_maintenance_logs
         WHERE school_id = $1 AND next_service_date IS NOT NULL AND next_service_date < CURRENT_DATE`,
        [schoolId]
      ),
      query(
        `SELECT r.id, r.route_name, r.route_code, v.registration_number, v.permitted_capacity,
                COUNT(a.id) FILTER (WHERE a.status = 'ACTIVE')::int AS student_count
         FROM transport_routes r
         LEFT JOIN transport_vehicles v ON v.id = r.vehicle_id
         LEFT JOIN student_transport_allocations a ON a.route_id = r.id
         WHERE r.school_id = $1
         GROUP BY r.id, v.registration_number, v.permitted_capacity
         ORDER BY student_count DESC LIMIT 10`,
        [schoolId]
      ),
      query(
        `SELECT t.*, r.route_name, v.registration_number, d.full_name AS driver_name
         FROM transport_trips t
         JOIN transport_routes r ON r.id = t.route_id
         JOIN transport_vehicles v ON v.id = t.vehicle_id
         LEFT JOIN transport_staff_profiles d ON d.id = t.driver_id
         WHERE t.school_id = $1 AND t.trip_date = CURRENT_DATE
         ORDER BY t.created_at DESC LIMIT 12`,
        [schoolId]
      ),
      query(
        `SELECT d.*, v.registration_number, v.vehicle_name
         FROM transport_vehicle_documents d
         JOIN transport_vehicles v ON v.id = d.vehicle_id
         WHERE d.school_id = $1 AND d.expiry_date <= CURRENT_DATE + INTERVAL '30 days'
         ORDER BY d.expiry_date ASC LIMIT 10`,
        [schoolId]
      ),
    ]);

  res.json({
    stats: {
      totalVehicles: vehRes.rows[0]?.total_vehicles || 0,
      activeVehicles: vehRes.rows[0]?.active_vehicles || 0,
      underMaintenance: vehRes.rows[0]?.maintenance_vehicles || 0,
      totalRoutes: routeRes.rows[0]?.total_routes || 0,
      activeRoutes: routeRes.rows[0]?.active_routes || 0,
      totalTransportStudents: allocRes.rows[0]?.total_transport_students || 0,
      drivers: staffRes.rows[0]?.drivers || 0,
      conductors: staffRes.rows[0]?.conductors || 0,
      todaysTrips: tripRes.rows[0]?.todays_trips || 0,
      pendingDocuments: docRes.rows[0]?.pending_docs || 0,
      overdueMaintenance: maintRes.rows[0]?.overdue_maintenance || 0,
    },
    routeDistribution: routeDistRes.rows,
    todaysTrips: todayTripsRes.rows,
    expiringDocuments: expiringDocsRes.rows,
  });
});

// ==================== VEHICLES & DOCUMENTS ====================

router.get('/vehicles', requirePermission('transport.vehicles.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM transport_vehicles WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ vehicles: r.rows });
});

router.post('/vehicles', requirePermission('transport.vehicles.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    vehicleName: z.string().min(2).max(120),
    registrationNumber: z.string().min(3).max(50),
    vehicleType: z.string().default('SCHOOL_BUS'),
    manufacturer: z.string().optional(),
    model: z.string().optional(),
    seatingCapacity: z.coerce.number().int().positive(),
    permittedCapacity: z.coerce.number().int().positive(),
    fuelType: z.string().default('DIESEL'),
    gpsDeviceId: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const capCheck = validateVehicleCapacity(data);
  if (!capCheck.valid) return res.status(400).json({ message: capCheck.reason });

  const r = await query(
    `INSERT INTO transport_vehicles (
       school_id, vehicle_name, registration_number, vehicle_type, manufacturer, model,
       seating_capacity, permitted_capacity, fuel_type, gps_device_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      req.user.school_id,
      data.vehicleName.trim(),
      data.registrationNumber.trim().toUpperCase(),
      data.vehicleType,
      data.manufacturer || null,
      data.model || null,
      data.seatingCapacity,
      data.permittedCapacity,
      data.fuelType,
      data.gpsDeviceId || null,
    ]
  );
  res.status(201).json({ vehicle: r.rows[0] });
});

router.patch('/vehicles/:id', requirePermission('transport.vehicles.update'), async (req, res) => {
  await ensureDatabaseReady();
  const { status, currentOdometer, gpsDeviceId } = req.body;
  const r = await query(
    `UPDATE transport_vehicles
     SET status = COALESCE($1, status),
         current_odometer = COALESCE($2, current_odometer),
         gps_device_id = COALESCE($3, gps_device_id),
         updated_at = NOW()
     WHERE id = $4 AND school_id = $5 RETURNING *`,
    [status || null, currentOdometer ?? null, gpsDeviceId ?? null, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Vehicle not found' });
  res.json({ vehicle: r.rows[0] });
});

router.get('/vehicles/:id/documents', requirePermission('transport.documents.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM transport_vehicle_documents WHERE school_id = $1 AND vehicle_id = $2 ORDER BY expiry_date ASC`,
    [req.user.school_id, req.params.id]
  );
  res.json({ documents: r.rows });
});

router.post('/vehicles/:id/documents', requirePermission('transport.documents.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    documentType: z.enum(['RC', 'INSURANCE', 'FITNESS', 'PUC', 'ROAD_TAX', 'PERMIT', 'INSPECTION', 'OTHER']),
    documentNumber: z.string().min(2).max(100),
    issueDate: z.string().optional(),
    expiryDate: z.string().min(8),
    issuingAuthority: z.string().optional(),
    remarks: z.string().optional(),
  });
  const data = schema.parse(req.body);
  // Note: uploaded documents always start as PENDING, never auto-VERIFIED
  const r = await query(
    `INSERT INTO transport_vehicle_documents (
       school_id, vehicle_id, document_type, document_number, issue_date, expiry_date,
       issuing_authority, verification_status, remarks
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING',$8) RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.documentType,
      data.documentNumber.trim(),
      data.issueDate || null,
      data.expiryDate,
      data.issuingAuthority || null,
      data.remarks || null,
    ]
  );
  res.status(201).json({ document: r.rows[0] });
});

router.patch('/documents/:docId/verify', requirePermission('transport.documents.verify'), async (req, res) => {
  await ensureDatabaseReady();
  const status = req.body.status === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
  const r = await query(
    `UPDATE transport_vehicle_documents SET verification_status = $1, verified_by = $2
     WHERE id = $3 AND school_id = $4 RETURNING *`,
    [status, req.user.id, req.params.docId, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Document not found' });
  res.json({ document: r.rows[0] });
});

// ==================== STAFF (DRIVERS & CONDUCTORS) ====================

router.get('/staff', requirePermission('transport.staff.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM transport_staff_profiles WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ staff: r.rows });
});

router.post('/staff', requirePermission('transport.staff.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    employeeId: z.string().uuid().optional().or(z.literal('')),
    roleType: z.enum(['DRIVER', 'CONDUCTOR']).default('DRIVER'),
    fullName: z.string().min(2).max(160),
    phone: z.string().optional(),
    licenseNumber: z.string().optional(),
    licenseType: z.string().optional(),
    licenseExpiryDate: z.string().optional(),
    verificationStatus: z.enum(['PENDING', 'VERIFIED']).default('VERIFIED'),
  });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO transport_staff_profiles (
       school_id, employee_id, role_type, full_name, phone, license_number, license_type, license_expiry_date, verification_status
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      req.user.school_id,
      data.employeeId || null,
      data.roleType,
      data.fullName.trim(),
      data.phone || null,
      data.licenseNumber || null,
      data.licenseType || null,
      data.licenseExpiryDate || null,
      data.verificationStatus,
    ]
  );
  res.status(201).json({ staff: r.rows[0] });
});

// ==================== ROUTES & STOPS ====================

router.get('/routes', requirePermission('transport.routes.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT r.*, v.registration_number, v.vehicle_name, v.permitted_capacity,
            d.full_name AS driver_name, c.full_name AS conductor_name,
            COUNT(a.id) FILTER (WHERE a.status = 'ACTIVE')::int AS allocated_students
     FROM transport_routes r
     LEFT JOIN transport_vehicles v ON v.id = r.vehicle_id
     LEFT JOIN transport_staff_profiles d ON d.id = r.driver_id
     LEFT JOIN transport_staff_profiles c ON c.id = r.conductor_id
     LEFT JOIN student_transport_allocations a ON a.route_id = r.id
     WHERE r.school_id = $1
     GROUP BY r.id, v.registration_number, v.vehicle_name, v.permitted_capacity, d.full_name, c.full_name
     ORDER BY r.created_at DESC`,
    [req.user.school_id]
  );
  res.json({ routes: r.rows });
});

router.post('/routes', requirePermission('transport.routes.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    routeName: z.string().min(2).max(150),
    routeCode: z.string().min(2).max(50),
    startingPoint: z.string().min(2).max(160),
    destination: z.string().min(2).max(160),
    routeType: z.enum(['MORNING_PICKUP', 'AFTERNOON_DROP', 'BOTH', 'SPECIAL']).default('BOTH'),
    vehicleId: z.string().uuid().optional().or(z.literal('')),
    driverId: z.string().uuid().optional().or(z.literal('')),
    conductorId: z.string().uuid().optional().or(z.literal('')),
    estimatedDistanceKm: z.coerce.number().nonnegative().optional(),
    estimatedDurationMin: z.coerce.number().int().nonnegative().optional(),
  });
  const data = schema.parse(req.body);
  const r = await query(
    `INSERT INTO transport_routes (
       school_id, route_name, route_code, starting_point, destination, route_type,
       vehicle_id, driver_id, conductor_id, estimated_distance_km, estimated_duration_min
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      req.user.school_id,
      data.routeName.trim(),
      data.routeCode.trim().toUpperCase(),
      data.startingPoint.trim(),
      data.destination.trim(),
      data.routeType,
      data.vehicleId || null,
      data.driverId || null,
      data.conductorId || null,
      data.estimatedDistanceKm ?? null,
      data.estimatedDurationMin ?? null,
    ]
  );
  res.status(201).json({ route: r.rows[0] });
});

router.get('/routes/:id/stops', requirePermission('transport.routes.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM transport_route_stops WHERE school_id = $1 AND route_id = $2 ORDER BY stop_sequence ASC`,
    [req.user.school_id, req.params.id]
  );
  res.json({ stops: r.rows });
});

router.post('/routes/:id/stops', requirePermission('transport.stops.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    stopName: z.string().min(2).max(160),
    stopSequence: z.coerce.number().int().positive(),
    landmark: z.string().optional(),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    pickupTime: z.string().optional(),
    dropTime: z.string().optional(),
    monthlyFee: z.coerce.number().nonnegative().default(0),
  });
  const data = schema.parse(req.body);
  if (data.latitude != null && data.longitude != null) {
    const coord = validateCoordinates({ latitude: data.latitude, longitude: data.longitude });
    if (!coord.valid) return res.status(400).json({ message: coord.reason });
  }
  const r = await query(
    `INSERT INTO transport_route_stops (
       school_id, route_id, stop_name, landmark, latitude, longitude, stop_sequence, pickup_time, drop_time, monthly_fee
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.stopName.trim(),
      data.landmark || null,
      data.latitude ?? null,
      data.longitude ?? null,
      data.stopSequence,
      data.pickupTime || null,
      data.dropTime || null,
      fromPaise(toPaise(data.monthlyFee)),
    ]
  );
  res.status(201).json({ stop: r.rows[0] });
});

// ==================== STUDENT ALLOCATIONS ====================

router.get('/allocations', requirePermission('transport.allocations.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT a.*, s.first_name, s.last_name, s.admission_number,
            r.route_name, r.route_code, ps.stop_name AS pickup_stop_name, ds.stop_name AS drop_stop_name
     FROM student_transport_allocations a
     JOIN students s ON s.id = a.student_id
     JOIN transport_routes r ON r.id = a.route_id
     LEFT JOIN transport_route_stops ps ON ps.id = a.pickup_stop_id
     LEFT JOIN transport_route_stops ds ON ds.id = a.drop_stop_id
     WHERE a.school_id = $1
     ORDER BY a.created_at DESC LIMIT 300`,
    [req.user.school_id]
  );
  res.json({ allocations: r.rows });
});

router.post('/allocations', requirePermission('transport.allocations.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    studentId: z.string().uuid(),
    routeId: z.string().uuid(),
    pickupStopId: z.string().uuid().optional().or(z.literal('')),
    dropStopId: z.string().uuid().optional().or(z.literal('')),
    monthlyCharge: z.coerce.number().nonnegative().default(0),
    authorizedPickupContact: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const allocation = await withTransaction(async (client) => {
    const dup = await client.query(
      `SELECT id FROM student_transport_allocations WHERE school_id = $1 AND student_id = $2 AND status = 'ACTIVE'`,
      [schoolId, data.studentId]
    );
    if (dup.rows.length > 0) throw Object.assign(new Error('Student already has an active transport allocation'), { status: 409 });

    const routeRes = await client.query(
      `SELECT r.*, v.permitted_capacity FROM transport_routes r
       LEFT JOIN transport_vehicles v ON v.id = r.vehicle_id
       WHERE r.id = $1 AND r.school_id = $2 FOR UPDATE OF r`,
      [data.routeId, schoolId]
    );
    if (routeRes.rows.length === 0) throw Object.assign(new Error('Route not found'), { status: 404 });
    const route = routeRes.rows[0];

    const settings = await getSchoolTransportSettings(client, schoolId);
    if (route.permitted_capacity) {
      const cntRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM student_transport_allocations WHERE school_id = $1 AND route_id = $2 AND status = 'ACTIVE'`,
        [schoolId, route.id]
      );
      const capCheck = checkAllocationCapacity({
        activeAllocationsCount: cntRes.rows[0].cnt,
        permittedCapacity: route.permitted_capacity,
        allowOverCapacity: settings.allow_over_capacity,
      });
      if (!capCheck.allowed) throw Object.assign(new Error(capCheck.reason), { status: 400 });
    }

    const ins = await client.query(
      `INSERT INTO student_transport_allocations (
         school_id, student_id, route_id, pickup_stop_id, drop_stop_id, monthly_charge, authorized_pickup_contact
       ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        schoolId,
        data.studentId,
        data.routeId,
        data.pickupStopId || null,
        data.dropStopId || null,
        fromPaise(toPaise(data.monthlyCharge)),
        data.authorizedPickupContact || null,
      ]
    );
    return ins.rows[0];
  });
  res.status(201).json({ allocation });
});

// ==================== TRIPS & BOARDING ATTENDANCE ====================

router.get('/trips', requirePermission('transport.trips.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT t.*, r.route_name, v.registration_number, d.full_name AS driver_name
     FROM transport_trips t
     JOIN transport_routes r ON r.id = t.route_id
     JOIN transport_vehicles v ON v.id = t.vehicle_id
     LEFT JOIN transport_staff_profiles d ON d.id = t.driver_id
     WHERE t.school_id = $1
     ORDER BY t.trip_date DESC, t.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ trips: r.rows });
});

router.post('/trips', requirePermission('transport.trips.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    routeId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    driverId: z.string().uuid().optional().or(z.literal('')),
    tripDate: z.string().default(new Date().toISOString().slice(0, 10)),
    tripType: z.enum(['MORNING_PICKUP', 'AFTERNOON_DROP', 'SPECIAL', 'EVENT']).default('MORNING_PICKUP'),
    scheduledStartTime: z.string().optional(),
  });
  const data = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const trip = await withTransaction(async (client) => {
    const settings = await getSchoolTransportSettings(client, schoolId);
    const vehRes = await client.query(`SELECT * FROM transport_vehicles WHERE id = $1 AND school_id = $2`, [
      data.vehicleId,
      schoolId,
    ]);
    if (vehRes.rows.length === 0) throw Object.assign(new Error('Vehicle not found'), { status: 404 });
    const docsRes = await client.query(`SELECT * FROM transport_vehicle_documents WHERE vehicle_id = $1 AND school_id = $2`, [
      data.vehicleId,
      schoolId,
    ]);
    const comp = checkVehicleCompliance({
      vehicleStatus: vehRes.rows[0].status,
      documents: docsRes.rows,
      requireValidDocuments: settings.require_valid_documents,
      asOfDate: data.tripDate,
    });
    if (!comp.compliant) throw Object.assign(new Error(comp.reason), { status: 400 });

    if (data.driverId) {
      const drvRes = await client.query(`SELECT * FROM transport_staff_profiles WHERE id = $1 AND school_id = $2`, [
        data.driverId,
        schoolId,
      ]);
      if (drvRes.rows.length === 0) throw Object.assign(new Error('Driver not found'), { status: 404 });
      const drv = drvRes.rows[0];
      const elig = checkDriverEligibility({
        staffStatus: drv.status,
        verificationStatus: drv.verification_status,
        licenseExpiryDate: drv.license_expiry_date,
        asOfDate: data.tripDate,
      });
      if (!elig.eligible) throw Object.assign(new Error(elig.reason), { status: 400 });
    }

    const tripNumber = await generateTransportNumber(client, schoolId, 'TRIP', 'TRP');
    const ins = await client.query(
      `INSERT INTO transport_trips (
         school_id, trip_number, trip_date, trip_type, route_id, vehicle_id, driver_id, scheduled_start_time, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        schoolId,
        tripNumber,
        data.tripDate,
        data.tripType,
        data.routeId,
        data.vehicleId,
        data.driverId || null,
        data.scheduledStartTime || null,
        req.user.id,
      ]
    );
    const createdTrip = ins.rows[0];

    // Seed trip student attendance rows from active allocations on this route
    await client.query(
      `INSERT INTO transport_student_attendance (school_id, trip_id, student_id, stop_id, status)
       SELECT $1, $2, student_id, pickup_stop_id, 'SCHEDULED'
       FROM student_transport_allocations
       WHERE school_id = $1 AND route_id = $3 AND status = 'ACTIVE'
       ON CONFLICT (trip_id, student_id) DO NOTHING`,
      [schoolId, createdTrip.id, data.routeId]
    );

    return createdTrip;
  });

  res.status(201).json({ trip });
});

router.post('/trips/:id/start', requirePermission('transport.trips.start'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE transport_trips SET status = 'IN_PROGRESS', actual_start_time = NOW(), updated_at = NOW()
     WHERE id = $1 AND school_id = $2 AND status IN ('SCHEDULED', 'READY') RETURNING *`,
    [req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Scheduled trip not found' });
  res.json({ trip: r.rows[0] });
});

router.post('/trips/:id/complete', requirePermission('transport.trips.complete'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE transport_trips SET status = 'COMPLETED', actual_end_time = NOW(), odometer_end = COALESCE($1, odometer_end), updated_at = NOW()
     WHERE id = $2 AND school_id = $3 AND status = 'IN_PROGRESS' RETURNING *`,
    [req.body.odometerEnd ?? null, req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Active in-progress trip not found' });
  res.json({ trip: r.rows[0] });
});

router.get('/trips/:id/attendance', requirePermission('transport.attendance.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT a.*, s.first_name, s.last_name, s.admission_number, st.stop_name
     FROM transport_student_attendance a
     JOIN students s ON s.id = a.student_id
     LEFT JOIN transport_route_stops st ON st.id = a.stop_id
     WHERE a.school_id = $1 AND a.trip_id = $2
     ORDER BY s.first_name ASC`,
    [req.user.school_id, req.params.id]
  );
  res.json({ attendance: r.rows });
});

router.post('/trips/:id/attendance', requirePermission('transport.attendance.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    studentId: z.string().uuid(),
    status: z.enum(['BOARDED', 'ABSENT', 'DROPPED', 'EXCUSED']),
    correctionReason: z.string().optional(),
  });
  const data = schema.parse(req.body);

  const curRes = await query(
    `SELECT * FROM transport_student_attendance WHERE school_id = $1 AND trip_id = $2 AND student_id = $3`,
    [req.user.school_id, req.params.id, data.studentId]
  );
  const currentStatus = curRes.rows[0]?.status || 'SCHEDULED';
  const transition = validateBoardingTransition({
    currentStatus,
    nextStatus: data.status,
    hasCorrectionPermission: Boolean(data.correctionReason),
  });
  if (!transition.allowed) return res.status(400).json({ message: transition.reason });

  const r = await query(
    `INSERT INTO transport_student_attendance (school_id, trip_id, student_id, status, boarded_at, dropped_at, marked_by, correction_reason, updated_at)
     VALUES (
       $1,$2,$3,$4,
       CASE WHEN $4 = 'BOARDED' THEN NOW() ELSE NULL END,
       CASE WHEN $4 = 'DROPPED' THEN NOW() ELSE NULL END,
       $5,$6,NOW()
     )
     ON CONFLICT (trip_id, student_id) DO UPDATE SET
       status = EXCLUDED.status,
       boarded_at = COALESCE(transport_student_attendance.boarded_at, EXCLUDED.boarded_at),
       dropped_at = COALESCE(transport_student_attendance.dropped_at, EXCLUDED.dropped_at),
       marked_by = EXCLUDED.marked_by,
       correction_reason = COALESCE(EXCLUDED.correction_reason, transport_student_attendance.correction_reason),
       updated_at = NOW()
     RETURNING *`,
    [req.user.school_id, req.params.id, data.studentId, data.status, req.user.id, data.correctionReason || null]
  );
  res.json({ record: r.rows[0] });
});

// ==================== GPS, MAINTENANCE, FUEL, INCIDENTS, SETTINGS ====================

router.get('/gps/locations', requirePermission('transport.gps.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT l.*, v.registration_number, v.vehicle_name
     FROM transport_vehicle_locations l
     JOIN transport_vehicles v ON v.id = l.vehicle_id
     WHERE l.school_id = $1
     ORDER BY l.recorded_at DESC`,
    [req.user.school_id]
  );
  res.json({ locations: r.rows });
});

router.post('/gps/locations', requirePermission('transport.gps.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    vehicleId: z.string().uuid(),
    deviceId: z.string().optional(),
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    speedKmh: z.coerce.number().nonnegative().default(0),
  });
  const data = schema.parse(req.body);
  const coord = validateCoordinates(data);
  if (!coord.valid) return res.status(400).json({ message: coord.reason });

  const r = await withTransaction(async (client) => {
    const up = await client.query(
      `INSERT INTO transport_vehicle_locations (school_id, vehicle_id, device_id, latitude, longitude, speed_kmh, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,NOW())
       ON CONFLICT (school_id, vehicle_id) DO UPDATE SET
         device_id = COALESCE(EXCLUDED.device_id, transport_vehicle_locations.device_id),
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         speed_kmh = EXCLUDED.speed_kmh,
         recorded_at = NOW()
       RETURNING *`,
      [req.user.school_id, data.vehicleId, data.deviceId || null, coord.latitude, coord.longitude, data.speedKmh]
    );
    await client.query(
      `INSERT INTO transport_location_events (school_id, vehicle_id, latitude, longitude, speed_kmh)
       VALUES ($1,$2,$3,$4,$5)`,
      [req.user.school_id, data.vehicleId, coord.latitude, coord.longitude, data.speedKmh]
    );
    return up.rows[0];
  });
  res.json({ location: r });
});

router.get('/maintenance', requirePermission('transport.maintenance.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT m.*, v.registration_number, v.vehicle_name
     FROM transport_maintenance_logs m
     JOIN transport_vehicles v ON v.id = m.vehicle_id
     WHERE m.school_id = $1 ORDER BY m.service_date DESC LIMIT 100`,
    [req.user.school_id]
  );
  res.json({ logs: r.rows });
});

router.post('/maintenance', requirePermission('transport.maintenance.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    vehicleId: z.string().uuid(),
    maintenanceType: z.string().default('ROUTINE_SERVICING'),
    serviceDate: z.string().default(new Date().toISOString().slice(0, 10)),
    cost: z.coerce.number().nonnegative().default(0),
    description: z.string().optional(),
    nextServiceDate: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO transport_maintenance_logs (school_id, vehicle_id, maintenance_type, service_date, cost, description, next_service_date, recorded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [req.user.school_id, d.vehicleId, d.maintenanceType, d.serviceDate, fromPaise(toPaise(d.cost)), d.description || null, d.nextServiceDate || null, req.user.id]
  );
  res.status(201).json({ log: r.rows[0] });
});

router.get('/fuel', requirePermission('transport.fuel.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT f.*, v.registration_number, v.vehicle_name
     FROM transport_fuel_logs f
     JOIN transport_vehicles v ON v.id = f.vehicle_id
     WHERE f.school_id = $1 ORDER BY f.fuel_date DESC LIMIT 100`,
    [req.user.school_id]
  );
  res.json({ logs: r.rows });
});

router.post('/fuel', requirePermission('transport.fuel.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    vehicleId: z.string().uuid(),
    fuelDate: z.string().default(new Date().toISOString().slice(0, 10)),
    fuelType: z.string().default('DIESEL'),
    quantity: z.coerce.number().positive(),
    pricePerUnit: z.coerce.number().nonnegative(),
    odometerReading: z.coerce.number().int().nonnegative().optional(),
    fuelStation: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const totalPaise = Math.round(d.quantity * toPaise(d.pricePerUnit));
  const r = await query(
    `INSERT INTO transport_fuel_logs (school_id, vehicle_id, fuel_date, fuel_type, quantity, price_per_unit, total_cost, odometer_reading, fuel_station, recorded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [req.user.school_id, d.vehicleId, d.fuelDate, d.fuelType, d.quantity, fromPaise(toPaise(d.pricePerUnit)), fromPaise(totalPaise), d.odometerReading ?? null, d.fuelStation || null, req.user.id]
  );
  res.status(201).json({ log: r.rows[0] });
});

router.get('/incidents', requirePermission('transport.incidents.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT i.*, v.registration_number
     FROM transport_incidents i
     LEFT JOIN transport_vehicles v ON v.id = i.vehicle_id
     WHERE i.school_id = $1 ORDER BY i.created_at DESC LIMIT 100`,
    [req.user.school_id]
  );
  res.json({ incidents: r.rows });
});

router.post('/incidents', requirePermission('transport.incidents.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    vehicleId: z.string().uuid().optional().or(z.literal('')),
    category: z.string().default('OTHER'),
    locationLabel: z.string().optional(),
    description: z.string().min(3),
    immediateAction: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const inc = await withTransaction(async (client) => {
    const incidentNumber = await generateTransportNumber(client, schoolId, 'INCIDENT', 'INC');
    const r = await client.query(
      `INSERT INTO transport_incidents (school_id, incident_number, vehicle_id, category, location_label, description, immediate_action, reported_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [schoolId, incidentNumber, d.vehicleId || null, d.category, d.locationLabel || null, d.description, d.immediateAction || null, req.user.id]
    );
    return r.rows[0];
  });
  res.status(201).json({ incident: inc });
});

router.get('/settings', requirePermission('transport.settings.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const settings = await withTransaction((client) => getSchoolTransportSettings(client, req.user.school_id));
  res.json({ settings });
});

router.put('/settings', requirePermission('transport.settings.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    requireValidDocuments: z.boolean().default(true),
    requireConductor: z.boolean().default(false),
    allowOverCapacity: z.boolean().default(false),
    gpsTrackingEnabled: z.boolean().default(false),
    notifyParentsOnBoarding: z.boolean().default(true),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO transport_settings (school_id, require_valid_documents, require_conductor, allow_over_capacity, gps_tracking_enabled, notify_parents_on_boarding, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,NOW())
     ON CONFLICT (school_id) DO UPDATE SET
       require_valid_documents = EXCLUDED.require_valid_documents,
       require_conductor = EXCLUDED.require_conductor,
       allow_over_capacity = EXCLUDED.allow_over_capacity,
       gps_tracking_enabled = EXCLUDED.gps_tracking_enabled,
       notify_parents_on_boarding = EXCLUDED.notify_parents_on_boarding,
       updated_at = NOW()
     RETURNING *`,
    [req.user.school_id, d.requireValidDocuments, d.requireConductor, d.allowOverCapacity, d.gpsTrackingEnabled, d.notifyParentsOnBoarding]
  );
  res.json({ settings: r.rows[0] });
});

module.exports = router;

import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { swaggerDocument } from './config/swagger';
import { resolveTenant } from './middleware/tenant';

const env = require('./config/env');
const { query } = require('./config/db');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const schoolsRoutes = require('./routes/schools.routes');
const rolesRoutes = require('./routes/roles.routes');
const usersRoutes = require('./routes/users.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const schoolProfileRoutes = require('./routes/schoolProfile.routes');
const academicSessionsRoutes = require('./routes/academicSessions.routes');
const classesRoutes = require('./routes/classes.routes');
const subjectsRoutes = require('./routes/subjects.routes');
const departmentsRoutes = require('./routes/departments.routes');
const employeesRoutes = require('./routes/employees.routes');
const designationsRoutes = require('./routes/designations.routes');
const calendarRoutes = require('./routes/calendar.routes');
const settingsRoutes = require('./routes/settings.routes');
const admissionsRoutes = require('./routes/admissions.routes');
const admissionsPublicRoutes = require('./routes/admissionsPublic.routes');
const studentsRoutes = require('./routes/students.routes');
const guardiansRoutes = require('./routes/guardians.routes');
const employeeWorkspaceRoutes = require('./routes/employeeWorkspace.routes');
const employeeTasksRoutes = require('./routes/employeeTasks.routes');
const timetableRoutes = require('./routes/timetable.routes');
const attendanceRoutes = require('./routes/attendance.routes');
const assignmentsRoutes = require('./routes/assignments.routes');
const examinationsRoutes = require('./routes/examinations.routes');
const feesRoutes = require('./routes/fees.routes');
const parentFeesRoutes = require('./routes/parentFees.routes');
const libraryRoutes = require('./routes/library.routes');
const parentLibraryRoutes = require('./routes/parentLibrary.routes');
const transportRoutes = require('./routes/transport.routes');
const parentTransportRoutes = require('./routes/parentTransport.routes');
const canteenRoutes = require('./routes/canteen.routes');
const parentCanteenRoutes = require('./routes/parentCanteen.routes');
const complaintsRoutes = require('./routes/complaints.routes');
const publicComplaintsRoutes = require('./routes/publicComplaints.routes');
const parentComplaintsRoutes = require('./routes/parentComplaints.routes');
const { userNotificationsRouter, schoolNotificationsRouter } = require('./routes/notifications.routes');
const hrRoutes = require('./routes/hr.routes');

const app = express();

app.use(helmet());
app.use(
  cors({
    origin:
      env.corsOrigin === '*'
        ? true
        : env.corsOrigin.split(',').map((origin: string) => origin.trim()),
    credentials: true,
  })
);
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '1mb' }));
app.use(resolveTenant);

async function healthHandler(_req: Request, res: Response) {
  try {
    await query('SELECT 1');
    return res.json({
      status: 'ok',
      version: 'v1',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      status: 'degraded',
      version: 'v1',
      database: 'disconnected',
      error: err?.message || 'Database unavailable',
      timestamp: new Date().toISOString(),
    });
  }
}

// Root status route
app.get('/', (_req: Request, res: Response) => {
  res.json({
    service: 'Apna-School Multi-Tenant SaaS API',
    status: 'running',
    version: 'v1',
    health: '/api/v1/health',
    docs: '/api/v1/docs',
  });
});

// Swagger / OpenAPI Documentation
app.get('/api/v1/docs.json', (_req: Request, res: Response) => res.json(swaggerDocument));
app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Versioned API v1
const v1Router = express.Router();
v1Router.get('/health', healthHandler);
v1Router.use('/auth', authRoutes);
v1Router.use('/schools', schoolsRoutes);
v1Router.use('/roles', rolesRoutes);
v1Router.use('/users', usersRoutes);
v1Router.use('/school/dashboard', dashboardRoutes);
v1Router.use('/school/academic-sessions', academicSessionsRoutes);
v1Router.use('/school/departments', departmentsRoutes);
v1Router.use('/school', designationsRoutes);
v1Router.use('/school', calendarRoutes);
v1Router.use('/school', settingsRoutes);
v1Router.use('/school/admissions', admissionsRoutes);
v1Router.use('/public/admissions', admissionsPublicRoutes);
v1Router.use('/school/students', studentsRoutes);
v1Router.use('/school/guardians', guardiansRoutes);
v1Router.use('/school/employee-tasks', employeeTasksRoutes);
v1Router.use('/school/timetable', timetableRoutes);
v1Router.use('/school/attendance', attendanceRoutes);
v1Router.use('/school/assignments', assignmentsRoutes);
v1Router.use('/school/examinations', examinationsRoutes);
v1Router.use('/school/fees', feesRoutes);
v1Router.use('/parent/fees', parentFeesRoutes);
v1Router.use('/school/library', libraryRoutes);
v1Router.use('/parent/library', parentLibraryRoutes);
v1Router.use('/school/transport', transportRoutes);
v1Router.use('/parent/transport', parentTransportRoutes);
v1Router.use('/school/canteen', canteenRoutes);
v1Router.use('/parent/canteen', parentCanteenRoutes);
v1Router.use('/school/complaints', complaintsRoutes);
v1Router.use('/public/complaints', publicComplaintsRoutes);
v1Router.use('/parent/complaints', parentComplaintsRoutes);
v1Router.use('/notifications', userNotificationsRouter);
v1Router.use('/school/notifications', schoolNotificationsRouter);
v1Router.use('/school/hr', hrRoutes);
v1Router.use('/employee', employeeWorkspaceRoutes);
v1Router.use('/school', employeesRoutes);
v1Router.use('/school', classesRoutes);
v1Router.use('/school', subjectsRoutes);
v1Router.use('/school', schoolProfileRoutes);

app.use('/api/v1', v1Router);

// Backward-compatible /api/* mount
app.get('/api/health', healthHandler);
app.use('/api/auth', authRoutes);
app.use('/api/schools', schoolsRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/school/dashboard', dashboardRoutes);
app.use('/api/school/academic-sessions', academicSessionsRoutes);
app.use('/api/school/departments', departmentsRoutes);
app.use('/api/school', designationsRoutes);
app.use('/api/school', calendarRoutes);
app.use('/api/school', settingsRoutes);
app.use('/api/school/admissions', admissionsRoutes);
app.use('/api/public/admissions', admissionsPublicRoutes);
app.use('/api/school/students', studentsRoutes);
app.use('/api/school/guardians', guardiansRoutes);
app.use('/api/school/employee-tasks', employeeTasksRoutes);
app.use('/api/school/timetable', timetableRoutes);
app.use('/api/school/attendance', attendanceRoutes);
app.use('/api/school/assignments', assignmentsRoutes);
app.use('/api/school/examinations', examinationsRoutes);
app.use('/api/school/fees', feesRoutes);
app.use('/api/parent/fees', parentFeesRoutes);
app.use('/api/school/library', libraryRoutes);
app.use('/api/parent/library', parentLibraryRoutes);
app.use('/api/school/transport', transportRoutes);
app.use('/api/parent/transport', parentTransportRoutes);
app.use('/api/school/canteen', canteenRoutes);
app.use('/api/parent/canteen', parentCanteenRoutes);
app.use('/api/school/complaints', complaintsRoutes);
app.use('/api/public/complaints', publicComplaintsRoutes);
app.use('/api/parent/complaints', parentComplaintsRoutes);
app.use('/api/notifications', userNotificationsRouter);
app.use('/api/school/notifications', schoolNotificationsRouter);
app.use('/api/school/hr', hrRoutes);
app.use('/api/employee', employeeWorkspaceRoutes);
app.use('/api/school', employeesRoutes);
app.use('/api/school', classesRoutes);
app.use('/api/school', subjectsRoutes);
app.use('/api/school', schoolProfileRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
module.exports = app;

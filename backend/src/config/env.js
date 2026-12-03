const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  pg: {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT) || 5432,
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'apna_school',
  },
  jwtSecret: process.env.JWT_SECRET || 'apna_school_dev_secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
  exposeDevOtp: process.env.EXPOSE_DEV_OTP !== 'false',
  corsOrigin: process.env.CORS_ORIGIN || '*',
};

module.exports = env;

import http from 'http';
import app from './app';
import { disconnectPrisma } from './config/prisma';

const env = require('./config/env');
const { pool } = require('./config/db');

const server = http.createServer(app);

server.listen(env.port, () => {
  console.log(`Apna-School API running on http://localhost:${env.port} (${env.nodeEnv})`);
  console.log(`Swagger Docs: http://localhost:${env.port}/api/v1/docs`);
});

async function shutdown(signal: string) {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  server.close(async () => {
    await Promise.allSettled([pool.end(), disconnectPrisma()]);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

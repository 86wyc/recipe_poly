import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    '[Database Connection Error] DATABASE_URL is not set. ' +
    'Set it in .env locally and in Vercel Environment Variables for production.'
  );
}

const pool = new Pool({
  connectionString,
  max: 1,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 10000,
  ssl: { rejectUnauthorized: false },
});

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]:', err);
});

export const db = drizzle(pool, { schema });

export async function closeDatabaseConnection(): Promise<void> {
  await pool.end();
}
import pg from 'pg';

let pool;

export function getDb() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 3000,
      statement_timeout: 5000,
    });
    pool.on('error', error => console.error('PostgreSQL idle connection failed', error.code ?? error.name));
  }
  return pool;
}

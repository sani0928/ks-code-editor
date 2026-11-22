import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const directory = new URL('../db/', import.meta.url);
const migrations = (await readdir(directory)).filter(name => /^\d+_[a-z_]+\.sql$/.test(name)).sort();
if (!migrations.length) throw new Error('No database migrations found');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  for (const migration of migrations) {
    await client.query(await readFile(new URL(migration, directory), 'utf8'));
    console.log(`Applied ${migration}`);
  }
} finally {
  await client.end();
}

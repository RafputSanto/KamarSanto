import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import { config } from './config';

// Membuat database bila belum ada, lalu menjalankan db/init.sql.
async function ensureDatabase() {
  const target = new URL(config.databaseUrl);
  const dbName = decodeURIComponent(target.pathname.slice(1));
  const adminUrl = new URL(config.databaseUrl);
  adminUrl.pathname = '/postgres'; // connect ke DB default untuk CREATE DATABASE
  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [dbName]);
  if (exists.rowCount === 0) {
    await client.query(`CREATE DATABASE "${dbName}"`);
    console.log('✓ Database dibuat:', dbName);
  } else {
    console.log('✓ Database sudah ada:', dbName);
  }
  await client.end();
}

async function runSchema() {
  const { pool } = await import('./db');
  const sqlPath = path.join(__dirname, '..', '..', 'db', 'init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await pool.query(sql);
  console.log('✓ Migrasi selesai: skema & seed data siap.');
  await pool.end();
}

(async () => {
  await ensureDatabase();
  await runSchema();
})().catch((e) => {
  console.error('✗ Migrasi gagal:', e.message);
  process.exit(1);
});

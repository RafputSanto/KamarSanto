import { Pool } from 'pg';
import { config } from './config';

// Pool koneksi PostgreSQL. Semua query memakai parameter ($1,$2,...)
// sehingga aman dari SQL injection (Ancaman #3).
export const pool = new Pool({ connectionString: config.databaseUrl });

pool.on('error', (err) => {
  console.error('Kesalahan tak terduga pada pool PostgreSQL', err);
});

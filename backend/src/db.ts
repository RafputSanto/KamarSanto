import { Pool, types } from 'pg';
import { config } from './config';

// Pool koneksi PostgreSQL. Semua query memakai parameter ($1,$2,...)
// sehingga aman dari SQL injection (Ancaman #3).
export const pool = new Pool({ connectionString: config.databaseUrl });
// Kolom DATE dikembalikan apa adanya ('2026-12-01'), tidak dikonversi ke zona waktu.
types.setTypeParser(1082, (value) => value);

pool.on('error', (err) => {
  console.error('Kesalahan tak terduga pada pool PostgreSQL', err);
});

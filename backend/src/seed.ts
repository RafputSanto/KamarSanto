import argon2 from 'argon2';
import { pool } from './db';

// Membuat 1 akun admin default. Jalankan: npm run seed
async function seed() {
  const adminPass = process.env.ADMIN_PASSWORD ?? 'Admin#12345';
  const hash = await argon2.hash(adminPass, { type: argon2.argon2id });
  await pool.query(
    `INSERT INTO users (email, password_hash, full_name, role)
     VALUES ($1,$2,'Administrator','admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    ['admin@kamarsanto.local', hash]
  );
  console.log('✓ Admin siap: admin@kamarsanto.local  /  password:', adminPass);
  await pool.end();
}

seed().catch((e) => {
  console.error('✗ Seed gagal:', e.message);
  process.exit(1);
});

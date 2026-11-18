import { Router } from 'express';
import { pool } from '../db';

const router = Router();

// Daftar seluruh kamar aktif.
router.get('/', async (_req, res) => {
  const result = await pool.query(
    `SELECT id, room_number, floor, monthly_price, description, is_active
     FROM rooms WHERE is_active = true ORDER BY room_number`
  );
  res.json(result.rows);
});

// Daftar paket sewa.
router.get('/plans', async (_req, res) => {
  const result = await pool.query(
    `SELECT id, name, duration_months, discount_pct FROM rental_plans ORDER BY duration_months`
  );
  res.json(result.rows);
});

// Cek ketersediaan sebuah kamar pada rentang tanggal tertentu.
router.get('/:id/availability', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id tidak valid' });
  const start = String(req.query.start ?? '');
  const end = String(req.query.end ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return res.status(400).json({ error: 'Parameter start & end wajib format YYYY-MM-DD' });
  }
  // Ketersediaan diperiksa dari tumpang tindih PERIODE, bukan sekadar kamar.
  const conflict = await pool.query(
    `SELECT 1 FROM bookings
     WHERE room_id=$1 AND status IN ('PENDING_PAYMENT','CONFIRMED')
       AND period && daterange($2,$3,'[)') LIMIT 1`,
    [id, start, end]
  );
  res.json({ roomId: id, start, end, available: conflict.rowCount === 0 });
});

export default router;

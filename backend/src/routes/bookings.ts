import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { computeTotalPrice } from '../pricing';
import { writeAudit } from '../audit';
import { bookingConflicts } from '../metrics';

const router = Router();

const createSchema = z.object({
  roomId: z.number().int().positive(),
  planId: z.number().int().positive(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// Buat reservasi baru (hold PENDING_PAYMENT selama 15 menit).
router.post('/', requireAuth, validate(createSchema), async (req, res) => {
  const userId = req.session.userId!;
  const { roomId, planId, startDate } = req.body;

  // Harga dihitung ulang server (Ancaman #5) — abaikan nominal dari klien.
  let priced;
  try {
    priced = await computeTotalPrice(roomId, planId);
  } catch {
    return res.status(400).json({ error: 'Kamar atau paket tidak valid' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const dates = await client.query(
      `SELECT $1::date AS start_date,
              ($1::date + ($2 || ' months')::interval)::date AS end_date`,
      [startDate, priced.months]
    );
    const { start_date, end_date } = dates.rows[0];

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    // Exclusion constraint PostgreSQL menolak periode bertabrakan (Ancaman #4).
    const inserted = await client.query(
      `INSERT INTO bookings
         (user_id, room_id, plan_id, start_date, end_date, status, total_price, expires_at)
       VALUES ($1,$2,$3,$4,$5,'PENDING_PAYMENT',$6,$7)
       RETURNING id, status, total_price, start_date, end_date, expires_at`,
      [userId, roomId, planId, start_date, end_date, priced.total, expiresAt]
    );
    await client.query('COMMIT');

    const b = inserted.rows[0];
    await writeAudit({ actorId: userId, action: 'BOOKING_CREATE', objectType: 'booking', objectId: b.id, detail: { roomId, planId }, ip: req.ip });
    res.status(201).json(b);
  } catch (e: any) {
    await client.query('ROLLBACK');
    if (e.code === '23P01') {
      // exclusion_violation → kamar sudah dipesan untuk periode itu
      bookingConflicts.inc(); // metrik: percobaan double booking ditolak
      return res.status(409).json({ error: 'Kamar sudah dipesan untuk periode tersebut' });
    }
    throw e;
  } finally {
    client.release();
  }
});

// Daftar booking milik sendiri.
router.get('/', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT id, room_id, plan_id, start_date, end_date, status, total_price, expires_at
     FROM bookings WHERE user_id=$1 ORDER BY created_at DESC`,
    [req.session.userId]
  );
  res.json(result.rows);
});

// Lihat satu booking — cek kepemilikan untuk cegah IDOR (Ancaman #8).
router.get('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id tidak valid' });
  const result = await pool.query(
    `SELECT id, user_id, room_id, plan_id, start_date, end_date, status, total_price, expires_at
     FROM bookings WHERE id=$1`,
    [id]
  );
  const b = result.rows[0];
  if (!b) return res.status(404).json({ error: 'Tidak ditemukan' });
  // Admin boleh akses semua; tenant hanya miliknya. 404 (bukan 403) agar tak membocorkan keberadaan data.
  if (req.session.role !== 'admin' && b.user_id !== req.session.userId) {
    return res.status(404).json({ error: 'Tidak ditemukan' });
  }
  res.json(b);
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { writeAudit } from '../audit';

const router = Router();

const paySchema = z.object({ idempotencyKey: z.string().min(8).max(100) });

// Pembayaran SIMULASI untuk sebuah booking (tanpa uang asli).
router.post('/:bookingId/simulate', requireAuth, validate(paySchema), async (req, res) => {
  const bookingId = Number(req.params.bookingId);
  if (!Number.isInteger(bookingId)) return res.status(400).json({ error: 'bookingId tidak valid' });
  const { idempotencyKey } = req.body;
  const userId = req.session.userId!;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Kunci baris booking agar aman dari request bersamaan (Ancaman #6).
    const bq = await client.query(
      `SELECT id, user_id, status, total_price, expires_at
       FROM bookings WHERE id=$1 FOR UPDATE`,
      [bookingId]
    );
    const b = bq.rows[0];
    if (!b) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Booking tidak ditemukan' }); }

    // Hanya pemilik booking yang boleh membayar (Ancaman #6 / #8).
    if (b.user_id !== userId) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Booking tidak ditemukan' }); }

    if (b.status === 'CONFIRMED') {
      await client.query('ROLLBACK');
      return res.json({ bookingId, status: 'CONFIRMED', message: 'Sudah dibayar' });
    }
    if (b.status !== 'PENDING_PAYMENT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Booking tidak bisa dibayar (status ${b.status})` });
    }
    if (new Date(b.expires_at).getTime() < Date.now()) {
      await client.query(`UPDATE bookings SET status='EXPIRED' WHERE id=$1`, [bookingId]);
      await client.query('COMMIT');
      return res.status(409).json({ error: 'Hold sudah kedaluwarsa' });
    }

    // Idempotensi (Ancaman #6): key unik → pembayaran berulang tidak menghasilkan transaksi ganda.
    try {
      await client.query(
        `INSERT INTO payments (booking_id, amount, status, idempotency_key)
         VALUES ($1,$2,'SUCCESS',$3)`,
        [bookingId, b.total_price, idempotencyKey]
      );
    } catch (e: any) {
      if (e.code === '23505') {
        await client.query('ROLLBACK');
        return res.json({ bookingId, status: 'CONFIRMED', message: 'Pembayaran sudah diproses (idempoten)' });
      }
      throw e;
    }

    // Konfirmasi atomik: catat pembayaran + ubah status dalam satu transaksi.
    await client.query(`UPDATE bookings SET status='CONFIRMED' WHERE id=$1`, [bookingId]);
    await client.query('COMMIT');
    await writeAudit({ actorId: userId, action: 'PAYMENT_SIMULATE', objectType: 'booking', objectId: bookingId, ip: req.ip });
    res.json({ bookingId, status: 'CONFIRMED', amount: b.total_price });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

export default router;

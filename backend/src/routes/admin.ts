import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { writeAudit } from '../audit';

const router = Router();

// Semua endpoint admin butuh role admin — RBAC di server (Ancaman #10).
router.use(requireRole('admin'));

// Semua booking dari semua penyewa, lengkap dengan email penyewanya
router.get('/bookings', async (_req, res) => {
  const result = await pool.query(
    `SELECT b.id, b.user_id, u.email, b.room_id, b.status, b.total_price, b.start_date, b.end_date
     FROM bookings b JOIN users u ON u.id = b.user_id
     ORDER BY b.created_at DESC LIMIT 200`
  );
  res.json(result.rows);
});

// Ubah harga per bulan sebuah kamar
const priceSchema = z.object({ monthlyPrice: z.number().positive() });
router.patch('/rooms/:id/price', validate(priceSchema), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id tidak valid' });
  const { monthlyPrice } = req.body;
  await pool.query('UPDATE rooms SET monthly_price=$1 WHERE id=$2', [monthlyPrice, id]);
  await writeAudit({ actorId: req.session.userId, action: 'ROOM_PRICE_UPDATE', objectType: 'room', objectId: id, detail: { monthlyPrice }, ip: req.ip });
  res.json({ ok: true });
});

// Jejak audit, lengkap dengan email pelakunya
router.get('/audit-logs', async (_req, res) => {
  const result = await pool.query(
    `SELECT a.id, a.actor_id, u.email AS actor_email, a.action, a.object_type,
            a.object_id, a.ip, a.created_at
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.created_at DESC LIMIT 200`
  );
  res.json(result.rows);
});

export default router;

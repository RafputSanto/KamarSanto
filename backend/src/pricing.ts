import { pool } from './db';

// Harga SELALU dihitung ulang di server dari data kamar + paket (Ancaman #5).
// Nilai nominal apa pun yang dikirim browser diabaikan.
export async function computeTotalPrice(
  roomId: number,
  planId: number
): Promise<{ total: number; months: number }> {
  const r = await pool.query(
    'SELECT monthly_price FROM rooms WHERE id=$1 AND is_active=true',
    [roomId]
  );
  const p = await pool.query(
    'SELECT duration_months, discount_pct FROM rental_plans WHERE id=$1',
    [planId]
  );
  if (r.rowCount === 0) throw new Error('ROOM_NOT_FOUND');
  if (p.rowCount === 0) throw new Error('PLAN_NOT_FOUND');

  const monthly = Number(r.rows[0].monthly_price);
  const months = Number(p.rows[0].duration_months);
  const discount = Number(p.rows[0].discount_pct);
  const gross = monthly * months;
  const total = Math.round(gross * (1 - discount / 100));
  return { total, months };
}

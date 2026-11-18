import { app } from './app';
import { config } from './config';
import { pool } from './db';
import { logger } from './logger';

// Setiap 60 detik: tandai hold PENDING_PAYMENT yang kedaluwarsa menjadi EXPIRED,
// sehingga slot kamar dilepas kembali (mendukung Ancaman #4 & #12).
async function sweepExpired() {
  try {
    const r = await pool.query(
      `UPDATE bookings SET status='EXPIRED'
       WHERE status='PENDING_PAYMENT' AND expires_at < now()`
    );
    if (r.rowCount && r.rowCount > 0) {
      logger.info({ expired: r.rowCount }, 'Hold kedaluwarsa dibersihkan');
    }
  } catch (e) {
    logger.error({ e }, 'Gagal menjalankan sweep hold kedaluwarsa');
  }
}
setInterval(sweepExpired, 60_000);

app.listen(config.port, () => {
  logger.info(`Backend Kamar Santo berjalan di http://localhost:${config.port}`);
});

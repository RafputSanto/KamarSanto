import { pool } from './db';

// Menulis jejak audit (Ancaman #7: Repudiation).
export async function writeAudit(opts: {
  actorId?: number | null;
  action: string;
  objectType?: string;
  objectId?: string | number;
  detail?: unknown;
  ip?: string;
}): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO audit_logs (actor_id, action, object_type, object_id, detail, ip)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        opts.actorId ?? null,
        opts.action,
        opts.objectType ?? null,
        opts.objectId != null ? String(opts.objectId) : null,
        opts.detail ? JSON.stringify(opts.detail) : null,
        opts.ip ?? null,
      ]
    );
  } catch (e) {
    // audit tidak boleh menjatuhkan request utama; cukup catat
    console.error('Gagal menulis audit log', e);
  }
}

import { Request, Response, NextFunction } from 'express';
import { config } from '../config';

// Proteksi CSRF berbasis pemeriksaan Origin untuk request yang mengubah data,
// dikombinasikan dengan cookie SameSite=lax (Ancaman #11).
// Catatan: tanpa header Origin (mis. curl/PowerShell saat testing) diizinkan
// HANYA di non-produksi, supaya pengujian CLI tetap bisa jalan.
export function originCheck(req: Request, res: Response, next: NextFunction) {
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'];
  if (mutating.includes(req.method)) {
    const origin = req.get('origin');
    if (origin) {
      if (origin !== config.corsOrigin) {
        return res.status(403).json({ error: 'Origin tidak diizinkan (proteksi CSRF)' });
      }
    } else if (config.isProd) {
      return res.status(403).json({ error: 'Origin wajib (proteksi CSRF)' });
    }
  }
  next();
}

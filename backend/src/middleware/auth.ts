import { Request, Response, NextFunction } from 'express';

// Memperluas tipe sesi dengan data pengguna yang login.
declare module 'express-session' {
  interface SessionData {
    userId?: number;
    role?: 'tenant' | 'admin';
  }
}

// Wajib login.
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Belum login' });
  }
  next();
}

// Wajib role tertentu — RBAC DILAKUKAN DI SERVER (Ancaman #10),
// bukan sekadar menyembunyikan tombol di frontend.
export function requireRole(role: 'admin' | 'tenant') {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Belum login' });
    if (req.session.role !== role) {
      return res.status(403).json({ error: 'Akses ditolak' });
    }
    next();
  };
}

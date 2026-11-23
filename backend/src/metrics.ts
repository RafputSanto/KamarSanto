import client from '@prometheus-io/client';
import type { Request, Response, NextFunction } from 'express';

export const register = new client.Registry();
client.collectDefaultMetrics({ register }); // CPU, memori, event loop Node.js

export const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP request',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [register],
});

export const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Durasi HTTP request (detik)',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

export const loginAttempts = new client.Counter({
  name: 'auth_login_attempts_total',
  help: 'Percobaan login berdasarkan hasil',
  labelNames: ['result'] as const,
  registers: [register],
});

// Inisialisasi semua label ke 0 agar seri sudah ada sejak awal.
// Tanpa ini, lonjakan pertama (mis. "blocked") tidak terhitung oleh increase()/rate().
for (const result of ['success', 'failure', 'blocked']) loginAttempts.inc({ result }, 0);

export const bookingConflicts = new client.Counter({
  name: 'booking_conflicts_total',
  help: 'Booking ditolak karena bentrok (anti double booking)',
  registers: [register],
});

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // Pakai pola route (/api/rooms/:id), BUKAN URL mentah (/api/rooms/7),
    // supaya jumlah label tidak meledak (high cardinality).
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { config } from './config';
import { pool } from './db';
import { logger } from './logger';
import { originCheck } from './middleware/csrf';
import authRoutes from './routes/auth';
import roomRoutes from './routes/rooms';
import bookingRoutes from './routes/bookings';
import paymentRoutes from './routes/payments';
import adminRoutes from './routes/admin';
import { register, metricsMiddleware } from './metrics';

const PgSession = connectPgSimple(session);
export const app = express();

app.set('trust proxy', 1); // di belakang Nginx (Fase 2)
app.use(pinoHttp({ logger }));

// Security headers (Ancaman #9). CORP cross-origin agar frontend di port lain bisa fetch.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

app.use(metricsMiddleware);

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.use(express.json({ limit: '100kb' }));
app.use(cors({ origin: config.corsOrigin, credentials: true }));

app.use(
  session({
    store: new PgSession({ pool, tableName: 'session', createTableIfMissing: false }),
    name: 'connect.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,            // Ancaman #2
      secure: config.isProd,     // hanya via HTTPS di produksi
      sameSite: 'lax',           // Ancaman #11
      maxAge: 1000 * 60 * 60 * 2 // 2 jam
    },
  })
);

// Rate limit global ringan (Ancaman #12).
app.use(rateLimit({ windowMs: 60_000, max: 100, standardHeaders: true, legacyHeaders: false }));

// Proteksi CSRF (Origin check) untuk semua request yang mengubah data.
app.use(originCheck);

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

// Error handler terpusat — jangan bocorkan detail internal ke klien.
app.use((err: any, req: any, res: any, _next: any) => {
  logger.error({ err }, 'Unhandled error');
  if (res.headersSent) return;
  res.status(500).json({
    error: 'Terjadi kesalahan server',
    ...(config.isProd ? {} : { detail: String(err?.message ?? err) }),
  });
});

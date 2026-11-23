import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool } from '../db';
import { validate } from '../middleware/validate';
import { writeAudit } from '../audit';
import { loginAttempts } from '../metrics';

const router = Router();

// Rate limit ketat khusus login (Ancaman #1: brute force / credential stuffing).
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan login, coba lagi nanti' },
  // Catat juga percobaan yang diblokir rate limiter (sinyal brute force).
  handler: (_req, res, _next, options) => {
    loginAttempts.inc({ result: 'blocked' });
    res.status(options.statusCode).json(options.message);
  },
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(1).max(100),
});

router.post('/register', validate(registerSchema), async (req, res) => {
  const { email, password, fullName } = req.body;
  const hash = await argon2.hash(password, { type: argon2.argon2id }); // Ancaman #1
  try {
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ($1,$2,$3,'tenant') RETURNING id, email, role`,
      [email, hash, fullName]
    );
    const user = result.rows[0];
    await writeAudit({ actorId: user.id, action: 'REGISTER', objectType: 'user', objectId: user.id, ip: req.ip });
    res.status(201).json({ id: user.id, email: user.email, role: user.role });
  } catch (e: any) {
    if (e.code === '23505') return res.status(409).json({ error: 'Email sudah terdaftar' });
    throw e;
  }
});

const loginSchema = z.object({ email: z.string().email(), password: z.string() });

router.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const result = await pool.query(
    'SELECT id, password_hash, role FROM users WHERE email=$1',
    [email]
  );
  const user = result.rows[0];
  const invalid = () => {
    loginAttempts.inc({ result: 'failure' }); // metrik: login gagal
    return res.status(401).json({ error: 'Email atau password salah' });
  };

  // Pesan error seragam agar tidak membocorkan email mana yang terdaftar.
  if (!user) {
    await argon2.hash(password).catch(() => {}); // ratakan waktu respons
    return invalid();
  }
  const ok = await argon2.verify(user.password_hash, password);
  if (!ok) {
    await writeAudit({ actorId: user.id, action: 'LOGIN_FAILED', objectType: 'user', objectId: user.id, ip: req.ip });
    return invalid();
  }

  // Rotasi sesi setelah login untuk cegah session fixation (Ancaman #2).
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Gagal membuat sesi' });
    req.session.userId = user.id;
    req.session.role = user.role;
    writeAudit({ actorId: user.id, action: 'LOGIN_SUCCESS', objectType: 'user', objectId: user.id, ip: req.ip });
    loginAttempts.inc({ result: 'success' }); // metrik: login berhasil
    res.json({ id: user.id, role: user.role });
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

router.get('/me', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Belum login' });
  const result = await pool.query(
    'SELECT id, email, full_name, role FROM users WHERE id=$1',
    [req.session.userId]
  );
  if (result.rowCount === 0) return res.status(401).json({ error: 'Belum login' });
  res.json(result.rows[0]);
});

export default router;

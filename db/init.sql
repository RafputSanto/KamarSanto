-- ============================================================
-- Kamar Santo — Skema Database (Fase 1)
-- Dijalankan otomatis oleh: npm run migrate
-- ============================================================

-- Ekstensi untuk exclusion constraint (gabungan = dan overlap &&)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Tabel sesi (dipakai connect-pg-simple untuk menyimpan sesi di DB)
CREATE TABLE IF NOT EXISTS "session" (
  "sid"    varchar NOT NULL COLLATE "default",
  "sess"   json NOT NULL,
  "expire" timestamp(6) NOT NULL,
  CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- Users (Penyewa / Admin)
CREATE TABLE IF NOT EXISTS users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,                     -- Argon2id (Ancaman #1)
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'tenant'
                   CHECK (role IN ('tenant','admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Kamar (18 unit)
CREATE TABLE IF NOT EXISTS rooms (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_number   TEXT UNIQUE NOT NULL,
  floor         INT  NOT NULL,
  monthly_price NUMERIC(12,2) NOT NULL,            -- sumber kebenaran harga (Ancaman #5)
  description   TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT true
);

-- Paket sewa (3 / 6 / 12 bulan)
CREATE TABLE IF NOT EXISTS rental_plans (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name            TEXT NOT NULL,
  duration_months INT  NOT NULL UNIQUE,
  discount_pct    NUMERIC(5,2) NOT NULL DEFAULT 0  -- diskon dihitung server, bukan klien
);

-- Reservasi
CREATE TABLE IF NOT EXISTS bookings (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  room_id     BIGINT NOT NULL REFERENCES rooms(id),
  plan_id     BIGINT NOT NULL REFERENCES rental_plans(id),
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  -- rentang sewa [mulai, selesai) sebagai kolom turunan untuk pengecekan tabrakan
  period      DATERANGE GENERATED ALWAYS AS (daterange(start_date, end_date, '[)')) STORED,
  status      TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
                 CHECK (status IN ('PENDING_PAYMENT','CONFIRMED','EXPIRED','CANCELLED')),
  total_price NUMERIC(12,2) NOT NULL,              -- snapshot harga dari server (Ancaman #5)
  expires_at  TIMESTAMPTZ NOT NULL,               -- hold 15 menit
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date > start_date)
);

-- LAPISAN PERTAHANAN TERAKHIR anti double-booking (Ancaman #4):
-- dua booking AKTIF pada kamar sama dengan periode yang tumpang tindih DITOLAK database.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS no_overlapping_active_bookings;
ALTER TABLE bookings
  ADD CONSTRAINT no_overlapping_active_bookings
  EXCLUDE USING gist (room_id WITH =, period WITH &&)
  WHERE (status IN ('PENDING_PAYMENT','CONFIRMED'));

-- Pembayaran simulasi
CREATE TABLE IF NOT EXISTS payments (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id      BIGINT NOT NULL REFERENCES bookings(id),
  amount          NUMERIC(12,2) NOT NULL,
  status          TEXT NOT NULL DEFAULT 'SUCCESS'
                     CHECK (status IN ('SUCCESS','FAILED')),
  idempotency_key TEXT NOT NULL UNIQUE,            -- cegah pembayaran ganda (Ancaman #6)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit log (Ancaman #7: non-repudiation)
CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    BIGINT REFERENCES users(id),
  action      TEXT NOT NULL,
  object_type TEXT,
  object_id   TEXT,
  detail      JSONB,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- SEED DATA
-- ============================================================

-- 18 kamar: lantai 1 (K01–K09), lantai 2 (K10–K18)
INSERT INTO rooms (room_number, floor, monthly_price, description)
SELECT 'K' || lpad(g::text, 2, '0'),
       CASE WHEN g <= 9 THEN 1 ELSE 2 END,
       850000 + (g % 3) * 100000,
       'Kamar kos standar, kasur, lemari, kamar mandi dalam'
FROM generate_series(1, 18) AS g
ON CONFLICT (room_number) DO NOTHING;

-- 3 paket sewa
INSERT INTO rental_plans (name, duration_months, discount_pct) VALUES
  ('3 Bulan',  3,  0),
  ('6 Bulan',  6,  5),
  ('12 Bulan', 12, 10)
ON CONFLICT (duration_months) DO NOTHING;

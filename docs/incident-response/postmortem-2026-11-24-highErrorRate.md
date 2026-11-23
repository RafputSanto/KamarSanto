# Postmortem — Daftar kamar error 500 setelah deploy (simulasi)

| | |
|---|---|
| Tanggal | 24 November 2026 |
| Severity | critical (HighErrorRate) |
| Layanan terdampak | `GET /api/rooms` (halaman daftar kamar) |
| Durasi dampak | ± 6 menit |
| Status | Selesai — rollback |

Format *blameless*: fokus pada sistem dan proses, bukan menyalahkan individu.

## Ringkasan
Deploy backend versi `v2-bad` membawa salah ketik nama tabel (`roomz`) pada query daftar kamar.
Endpoint `/api/rooms` mengembalikan 500 untuk semua pengguna. Healthcheck container tetap hijau
karena `/api/health` tidak menyentuh tabel `rooms`. Insiden terdeteksi oleh alert metrik
`HighErrorRate` dan dipulihkan dengan rollback ke image `v1-good`.

## Kronologi (WIB)
| Waktu | Kejadian |
|---|---|
| 06:37 | Deploy `kamar-santo-backend:v2-bad` |
| 06:37 | Request `/api/rooms` mulai berstatus 500 |
| 06:39 | `HighErrorRate` → PENDING (deteksi) |
| 06:41 | `HighErrorRate` → FIRING |
| 06:41 | Investigasi log: `relation "roomz" does not exist` (PostgreSQL 42P01) |
| 06:43 | Rollback ke `v1-good` (`docker compose up -d --no-build backend`) |
| 06:43 | Request kembali 200 (± 1 detik 502 saat pergantian container) |
| 06:4x | `HighErrorRate` → INACTIVE |

## Metrik
- **MTTD** (deploy → terdeteksi): ± 2 menit
- **MTTR** (deploy → layanan pulih): ± 6 menit
- Waktu rollback itu sendiri: < 10 detik

## Akar masalah
Salah ketik nama tabel di `backend/src/routes/rooms.ts`. Kesalahan lolos karena:
1. TypeScript tidak memeriksa isi string SQL.
2. Tidak ada test integrasi yang memanggil `/api/rooms` terhadap database sungguhan sebelum deploy.
3. Healthcheck hanya memeriksa proses hidup, bukan fungsi utama.

## Yang berjalan baik
- Alert metrik menangkap masalah yang tidak terlihat oleh healthcheck.
- Error handler tidak membocorkan stack trace ke klien (detail hanya di log server).
- Image versi sebelumnya tersedia (`v1-good`) sehingga rollback cepat tanpa build ulang.

## Yang perlu diperbaiki (action items)
| # | Tindakan | Jenis |
|---|---|---|
| 1 | Tambah *smoke test* di pipeline: setelah `docker compose up`, panggil `/api/rooms` dan wajib 200 | pencegahan |
| 2 | Healthcheck backend ikut menjalankan query ringan ke tabel `rooms` | deteksi |
| 3 | Tag image dengan commit SHA di CI, bukan hanya `latest` | pemulihan |
| 4 | Pertimbangkan deploy bertahap (blue-green) untuk menghindari 502 saat pergantian | pemulihan |
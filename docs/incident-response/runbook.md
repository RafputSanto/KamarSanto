# Runbook Incident Response — Kamar Santo

Panduan penanganan untuk setiap alert Prometheus (`monitoring/prometheus/alerts.yml`).
Dashboard: Grafana → Kamar Santo → Security Overview (http://127.0.0.1:3001).

## Tingkat keparahan
| Severity | Arti | Target respons |
|---|---|---|
| critical | Layanan terganggu atau serangan aktif | segera (< 15 menit) |
| warning | Indikasi aktivitas mencurigakan, layanan normal | < 1 jam |

## Alat respons insiden (otomatis, Ansible)
Semua tindakan produksi dijalankan oleh playbook Ansible di folder `ansible/` dan dipicu dari
GitHub → **Actions → Incident Response (Ansible) → Run workflow**. Kunci SSH CI dibatasi forced command
(`deploy/deploy.sh`), sehingga hanya aksi berikut yang bisa dijalankan:

| Aksi | Playbook | Kapan dipakai |
|---|---|---|
| `verify` | `verify.yml` | Langkah pertama setiap alert: status kontainer, versi berjalan, smoke test |
| `rollback` | `rollback.yml` | Insiden setelah deploy: kembali ke rilis sebelumnya (pakai image `:rollback` bila cocok, tanpa build) |
| `simulate-failed-deploy` | `deploy.yml -e expect_rooms=99` | Latihan/uji bahwa rollback otomatis bekerja |
| `hardening-check` | `hardening.yml --check` | Cek drift konfigurasi host (SSH, UFW, fail2ban, sysctl, Docker daemon) |

Deploy dari pipeline (`deploy.yml`) sudah melakukan **rollback otomatis** bila `docker compose up --wait`
atau smoke test gagal. Riwayat rilis tercatat di `~/.kamar-santo-releases.log` pada VM.
Jika GitHub Actions tidak tersedia, jalankan langsung di VM:
`cd ~/Kamar-Santo/ansible && ansible-playbook rollback.yml`.

---

## LoginBruteForce (critical)
**Arti:** lebih dari 5 login gagal dalam 5 menit → indikasi brute force / credential stuffing.

**Cek:**
1. Dashboard panel "Percobaan login per menit" dan "Respons 4xx per route".
2. Audit log percobaan gagal:
   `docker compose exec db psql -U kamar_santo -d kamar_santo -c "SELECT created_at, actor_id, ip FROM audit_logs WHERE action='LOGIN_FAILED' ORDER BY created_at DESC LIMIT 20;"`
3. Tentukan: satu IP banyak akun (credential stuffing) atau satu akun banyak percobaan (brute force).

**Tindakan:**
- Rate limiter login (10 / 15 menit / IP) sudah menahan otomatis — pastikan `LoginRateLimited` juga aktif.
- Jika satu IP terus menyerang: blokir di Nginx (`deny <ip>;`) lalu `docker compose up -d --build nginx`.
- Jika satu akun jadi sasaran: hubungi pemilik akun, sarankan ganti password.

## LoginRateLimited (warning)
**Arti:** rate limiter menolak percobaan login (HTTP 429). Kontrol bekerja.
**Tindakan:** pantau; tangani bersama `LoginBruteForce` bila keduanya aktif.

## DoubleBookingAttempt (warning)
**Arti:** database menolak booking bentrok (exclusion constraint). UI sudah mencegah ini,
jadi kejadian ini berarti **request langsung ke API (bypass UI)** atau race condition.
**Cek:** `docker compose logs backend | Select-String "409"` dan audit log `BOOKING_CREATE` di sekitar waktu itu.
**Tindakan:** tidak ada data rusak (constraint menahan). Bila berulang dari user yang sama → investigasi akun.

## HighErrorRate (critical)
**Arti:** lebih dari 5% request berakhir 5xx selama 2 menit.
**Cek:**
1. Kapan deploy terakhir? Lihat run terakhir job **Deploy ke Azure** atau `~/.kamar-santo-releases.log`.
2. Log error: `docker compose logs backend --tail 50`.
**Tindakan:**
- Jalankan aksi `verify` untuk memastikan cakupan masalah.
- Jika muncul setelah deploy → jalankan aksi **`rollback`** (Ansible), lalu `verify`.
- Jika tidak terkait deploy → cek koneksi database (`docker compose ps db`).
- Setelah pulih: tulis postmortem di folder ini.

## BackendDown (critical)
**Arti:** Prometheus tidak bisa scrape backend > 1 menit.
**Cek:** `docker compose ps` dan `docker compose logs backend --tail 50`.
**Tindakan:** `docker compose up -d backend`; jika gagal start setelah deploy → aksi `rollback` seperti di atas.

---

## Prosedur rilis (agar rollback selalu mungkin)
Ditangani otomatis oleh `ansible/deploy.yml` di setiap deploy:
1. Image yang sedang berjalan ditandai `:rollback` dan commit-nya dicatat di `~/.kamar-santo-rollback-sha`.
2. Kode baru di-deploy, ditunggu sampai semua kontainer healthy, lalu smoke test.
3. Gagal di langkah mana pun → kembali otomatis ke versi sebelumnya dan pipeline ditandai gagal.

## Setelah insiden
- Pastikan semua alert kembali INACTIVE dan aksi `verify` berhasil.
- Tulis postmortem blameless di folder ini (kronologi, akar masalah, MTTD/MTTR, action item).

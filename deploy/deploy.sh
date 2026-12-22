#!/usr/bin/env bash
# Forced command untuk kunci SSH GitHub Actions (authorized_keys: command="/home/santo/deploy.sh").
# Kunci CI hanya bisa memicu aksi di daftar ini; semua langkah dijalankan oleh playbook Ansible di VM.
# Pasang:  sed 's/\r$//' ~/Kamar-Santo/deploy/deploy.sh > ~/deploy.sh && chmod 700 ~/deploy.sh
set -euo pipefail

APP_DIR="$HOME/Kamar-Santo"
ACTION="${SSH_ORIGINAL_COMMAND:-deploy}"

exec 9>/tmp/kamar-santo-deploy.lock
flock -n 9 || { echo "Operasi lain sedang berjalan"; exit 1; }

# Playbook selalu diambil dari origin/main (versi yang sudah lolos semua gate pipeline).
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git -C "$APP_DIR" fetch --quiet origin main
git -C "$APP_DIR" archive origin/main ansible | tar -x -C "$WORK"
cd "$WORK/ansible"

run() { ANSIBLE_NOCOLOR=1 ansible-playbook "$@"; }

echo "[$(date -u +%H:%M:%S)] Aksi: $ACTION"
case "$ACTION" in
  deploy)                 run deploy.yml ;;
  simulate-failed-deploy) run deploy.yml -e expect_rooms=99 ;;   # uji rollback otomatis
  rollback)               run rollback.yml ;;
  verify)                 run verify.yml ;;
  hardening-check)
    out=$(run hardening.yml --check --diff 2>&1) || { echo "$out"; exit 1; }
    echo "$out"
    if grep -qE 'changed=[1-9]' <<<"$out"; then
      echo "DRIFT TERDETEKSI - konfigurasi host berbeda dari hardening.yml"; exit 3
    fi
    echo "HARDENING SESUAI - tidak ada drift"
    ;;
  *) echo "Aksi '$ACTION' tidak diizinkan"; exit 1 ;;
esac

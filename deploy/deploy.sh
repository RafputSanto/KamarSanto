#!/usr/bin/env bash
# Deploy Kamar Santo ke produksi: build, smoke test, rollback otomatis jika gagal.
# Dipanggil GitHub Actions lewat SSH forced command (kunci CI hanya bisa menjalankan script ini).
set -euo pipefail

APP_DIR="$HOME/Kamar-Santo"
DOMAIN="kamarsanto-rafput.eastasia.cloudapp.azure.com"
EXPECT_ROOMS="${EXPECT_ROOMS:-18}"   # bisa diubah admin saat uji rollback manual
SERVICES=(backend frontend nginx)

exec 9>/tmp/kamar-santo-deploy.lock
flock -n 9 || { echo "Deploy lain sedang berjalan"; exit 1; }

log() { echo "[$(date -u +%H:%M:%S)] $*"; }

smoke() {
  local path code rooms
  for path in /api/health /api/rooms/plans /api/rooms; do
    code=$(curl -sk -o /tmp/smoke-body -w '%{http_code}' \
      --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN$path") || code=000
    log "$path -> $code"
    [ "$code" = 200 ] || return 1
  done
  rooms=$(python3 -c 'import json; print(len(json.load(open("/tmp/smoke-body"))))') || return 1
  log "Jumlah kamar: $rooms (harus $EXPECT_ROOMS)"
  [ "$rooms" -eq "$EXPECT_ROOMS" ]
}

cd "$APP_DIR"
PREV=$(git rev-parse HEAD)
log "Versi berjalan: ${PREV:0:7}"

for s in "${SERVICES[@]}"; do
  if docker image inspect "kamar-santo-$s:latest" >/dev/null 2>&1; then
    docker tag "kamar-santo-$s:latest" "kamar-santo-$s:rollback"
  fi
done

git fetch --quiet origin main
git reset --quiet --hard origin/main
NEW=$(git rev-parse HEAD)
log "Versi baru: ${NEW:0:7}"

if docker compose up -d --build --wait --wait-timeout 300 && smoke; then
  docker image prune -f >/dev/null
  log "DEPLOY BERHASIL ${PREV:0:7} -> ${NEW:0:7}"
  exit 0
fi

log "SMOKE TEST GAGAL - rollback otomatis ke ${PREV:0:7}"
git reset --quiet --hard "$PREV"
for s in "${SERVICES[@]}"; do
  if docker image inspect "kamar-santo-$s:rollback" >/dev/null 2>&1; then
    docker tag "kamar-santo-$s:rollback" "kamar-santo-$s:latest"
  fi
done
docker compose up -d --no-build --wait --wait-timeout 300
if EXPECT_ROOMS=18 smoke; then
  log "ROLLBACK BERHASIL - produksi kembali ke ${PREV:0:7}"
else
  log "ROLLBACK GAGAL - perlu penanganan manual (lihat runbook)"
fi
exit 1

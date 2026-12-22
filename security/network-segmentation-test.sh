#!/usr/bin/env bash
# Uji segmentasi jaringan Docker (Network & Cloud Security, rubrik 3.3).
# Dijalankan di CI setelah stack berjalan. Gagal (exit 1) jika ada jalur yang seharusnya diblokir ternyata terbuka.
set -uo pipefail

P="${COMPOSE_PROJECT:-kamar-santo}"
IMG="alpine:3.22"
docker pull -q "$IMG" >/dev/null
fail=0

probe() { docker run --rm --network "${P}_$1" "$IMG" sh -c "$2" >/dev/null 2>&1; }
allow() { if probe "$2" "$3"; then echo "[OK]    $1"; else echo "[GAGAL] $1 (seharusnya BISA)"; fail=1; fi; }
deny()  { if probe "$2" "$3"; then echo "[GAGAL] $1 (seharusnya DIBLOKIR)"; fail=1; else echo "[OK]    $1 -> diblokir"; fi; }
tcp()   { echo "nc -z -w 3 $1 $2"; }
ip_of() { docker inspect -f "{{(index .NetworkSettings.Networks \"${P}_$2\").IPAddress}}" "$(docker compose ps -q "$1")"; }

DB_IP=$(ip_of db db_net)
BE_IP=$(ip_of backend app_net)
echo "IP db (db_net): $DB_IP | IP backend (app_net): $BE_IP"
echo

echo "== Kontrol positif (jalur yang memang dibutuhkan) =="
allow "edge_net -> internet (pembanding)"    edge_net    "$(tcp 1.1.1.1 443)"
allow "app_net  -> backend:8080 (Nginx->API)" app_net    "$(tcp backend 8080)"
allow "app_net  -> frontend:3000"            app_net     "$(tcp frontend 3000)"
allow "db_net   -> db:5432 (API->database)"  db_net      "$(tcp db 5432)"
allow "monitor_net -> prometheus:9090"       monitor_net "$(tcp prometheus 9090)"
echo

echo "== Jaringan internal tidak boleh keluar ke internet =="
deny  "app_net  -> internet"                 app_net     "$(tcp 1.1.1.1 443)"
deny  "db_net   -> internet"                 db_net      "$(tcp 1.1.1.1 443)"
echo

echo "== Isolasi antar-jaringan (least privilege) =="
deny  "edge_net -> backend:8080 (nama)"      edge_net    "$(tcp backend 8080)"
deny  "edge_net -> backend $BE_IP:8080 (IP)" edge_net    "$(tcp "$BE_IP" 8080)"
deny  "edge_net -> db $DB_IP:5432 (IP)"      edge_net    "$(tcp "$DB_IP" 5432)"
deny  "app_net  -> db:5432 (nama)"           app_net     "$(tcp db 5432)"
deny  "app_net  -> db $DB_IP:5432 (IP)"      app_net     "$(tcp "$DB_IP" 5432)"
deny  "monitor_net -> backend $BE_IP:8080"   monitor_net "$(tcp "$BE_IP" 8080)"
deny  "monitor_net -> db $DB_IP:5432"        monitor_net "$(tcp "$DB_IP" 5432)"
echo

echo "== Port yang dipublikasikan ke host =="
while read -r name ports; do
  if grep -qE '0\.0\.0\.0:|\[::\]:' <<<"$ports"; then
    if [[ "$name" == *nginx* ]]; then echo "[OK]    $name publik: $ports"
    else echo "[GAGAL] $name terbuka ke semua interface: $ports"; fail=1; fi
  else
    echo "[OK]    $name tidak publik ${ports:+($ports)}"
  fi
done < <(docker compose ps --format '{{.Name}} {{.Ports}}')

echo
if [ "$fail" -eq 0 ]; then echo "SEGMENTASI JARINGAN LULUS"; else echo "SEGMENTASI JARINGAN GAGAL"; fi
exit "$fail"

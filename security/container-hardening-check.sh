#!/usr/bin/env bash
# Uji hardening container yang sedang berjalan, dipetakan ke CIS Docker Benchmark
# v1.6.0 (bagian 4 Container Images dan 5 Container Runtime). Rubrik 3.1 Container Security.
# Gagal (exit 1) jika ada kontrol wajib yang tidak terpenuhi.
set -uo pipefail

READONLY_REQUIRED="backend prometheus"
HEALTH_REQUIRED="db backend frontend nginx"
fail=0
ok()   { printf '  [OK]    %-8s %s\n' "$1" "$2"; }
bad()  { printf '  [GAGAL] %-8s %s\n' "$1" "$2"; fail=1; }
info() { printf '  [INFO]  %-8s %s\n' "$1" "$2"; }

for id in $(docker compose ps -q); do
  j=$(docker inspect "$id")
  name=$(jq -r '.[0].Name' <<<"$j" | sed 's#^/##')
  svc=$(jq -r '.[0].Config.Labels["com.docker.compose.service"]' <<<"$j")
  q() { jq -r ".[0]$1" <<<"$j"; }
  echo "== $name ($svc)"

  # CIS 4.1 / 5.x: tidak ada proses yang berjalan sebagai root
  roots=$(docker top "$id" -eo uid,comm | awk 'NR>1 && $1==0 {print $2}' | xargs)
  [ -z "$roots" ] && ok "4.1" "semua proses berjalan sebagai non-root" || bad "4.1" "proses root: $roots"

  [ "$(q .HostConfig.Privileged)" = "false" ] && ok "5.4" "tidak privileged" || bad "5.4" "container privileged"

  if jq -e '.[0].HostConfig.CapDrop // [] | index("ALL")' <<<"$j" >/dev/null; then
    add=$(q '.HostConfig.CapAdd // [] | join(",")')
    ok "5.3" "cap_drop ALL${add:+ (cap_add minimal: $add)}"
  else bad "5.3" "capability tidak di-drop"; fi

  if jq -e '.[0].HostConfig.SecurityOpt // [] | map(startswith("no-new-privileges")) | any' <<<"$j" >/dev/null; then
    ok "5.25" "no-new-privileges aktif"; else bad "5.25" "no-new-privileges tidak aktif"; fi

  mem=$(q .HostConfig.Memory)
  [ "$mem" -gt 0 ] && ok "5.10" "batas memori $((mem / 1024 / 1024)) MB" || bad "5.10" "tanpa batas memori"
  cpu=$(q .HostConfig.NanoCpus)
  [ "$cpu" -gt 0 ] && ok "5.11" "batas CPU $(awk "BEGIN{print $cpu/1e9}") core" || bad "5.11" "tanpa batas CPU"
  pids=$(q '.HostConfig.PidsLimit // 0')
  [ "$pids" -gt 0 ] && ok "5.28" "batas proses (pids) $pids" || bad "5.28" "tanpa batas pids"

  if [ "$(q .HostConfig.ReadonlyRootfs)" = "true" ]; then ok "5.12" "root filesystem read-only"
  elif [[ " $READONLY_REQUIRED " == *" $svc "* ]]; then bad "5.12" "root filesystem harus read-only"
  else info "5.12" "root filesystem writable (risiko diterima, lihat laporan)"; fi

  [ "$(q .HostConfig.NetworkMode)" != "host" ] && ok "5.9" "tidak memakai network host" || bad "5.9" "network_mode host"
  [ "$(q .HostConfig.PidMode)" != "host" ] && ok "5.15" "tidak berbagi PID namespace host" || bad "5.15" "pid host"

  if jq -e '.[0].Mounts | map(.Source // "") | any(test("docker.sock"))' <<<"$j" >/dev/null; then
    bad "5.31" "docker.sock di-mount ke container"; else ok "5.31" "docker.sock tidak di-mount"; fi

  low=$(q '.NetworkSettings.Ports // {} | keys | map(split("/")[0] | tonumber) | map(select(. < 1024) | tostring) | join(",")')
  [ -z "$low" ] && ok "5.7" "tidak memakai port privileged di dalam container" || bad "5.7" "port privileged: $low"

  restart=$(q .HostConfig.RestartPolicy.Name)
  [ "$restart" != "no" ] && [ -n "$restart" ] && ok "5.14" "restart policy: $restart" || bad "5.14" "tanpa restart policy"

  if [ "$(q '.Config.Healthcheck != null')" = "true" ]; then ok "5.26" "healthcheck: $(q '.State.Health.Status // "ada"')"
  elif [[ " $HEALTH_REQUIRED " == *" $svc "* ]]; then bad "5.26" "healthcheck wajib untuk layanan aplikasi"
  else info "5.26" "tanpa healthcheck (image pihak ketiga, dipantau Prometheus)"; fi
  echo
done

if [ "$fail" -eq 0 ]; then echo "HARDENING CONTAINER LULUS"; else echo "HARDENING CONTAINER GAGAL"; fi
exit "$fail"

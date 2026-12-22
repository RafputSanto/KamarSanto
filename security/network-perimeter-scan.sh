#!/usr/bin/env bash
# Uji perimeter server produksi dari internet (Network & Cloud Security, rubrik 3.3).
# Memeriksa firewall (Azure NSG + UFW), konfigurasi SSH, TLS, redirect HTTPS, dan security header.
set -uo pipefail

HOST="${1:?pakai: $0 <domain>}"
ALLOWED="22 80 443"
fail=0
ok()  { echo "  [OK]    $*"; }
bad() { echo "  [GAGAL] $*"; fail=1; }

echo "== 1. Port yang terbuka dari internet (NSG + UFW) =="
PORTS="1-1024,2375,2376,3000,3001,3306,5432,6379,8080,8443,9090,9093,9100,27017"
nmap -Pn -T4 -p "$PORTS" --open -oG scan.gnmap "$HOST" >/dev/null
open=$(grep -oE '[0-9]+/open' scan.gnmap | cut -d/ -f1 | sort -n | xargs)
echo "  Port terbuka: ${open:-tidak ada}"
for p in $open; do
  case " $ALLOWED " in *" $p "*) ok "port $p diizinkan" ;; *) bad "port $p terbuka padahal tidak diizinkan" ;; esac
done
for p in $ALLOWED; do
  case " $open " in *" $p "*) ;; *) bad "port $p yang dibutuhkan tidak terbuka" ;; esac
done
for p in 5432 9090 3001 3000 8080; do
  case " $open " in *" $p "*) ;; *) ok "port $p (database/monitoring/internal) tertutup" ;; esac
done

echo "== 2. SSH hanya menerima kunci publik =="
methods=$(nmap -Pn -p 22 --script ssh-auth-methods --script-args ssh.user=santo "$HOST" \
  | awk '/Supported authentication methods/{f=1;next} f&&/^\|/{gsub(/[|_ ]/,"");print;next} f{exit}' | xargs)
echo "  Metode autentikasi: ${methods:-tidak terbaca}"
if grep -qiE 'password|keyboard-interactive' <<<"$methods"; then bad "SSH masih menerima password"
elif grep -qi publickey <<<"$methods"; then ok "SSH hanya publickey"
else bad "metode autentikasi SSH tidak terbaca"; fi

echo "== 3. Versi TLS =="
nmap -Pn -p 443 --script ssl-enum-ciphers "$HOST" > tls.txt
for v in SSLv3 TLSv1.0 TLSv1.1; do
  if grep -q "$v:" tls.txt; then bad "$v masih diterima"; else ok "$v ditolak"; fi
done
grep -q "TLSv1.2:" tls.txt && ok "TLSv1.2 aktif" || bad "TLSv1.2 tidak aktif"
grep -q "TLSv1.3:" tls.txt && ok "TLSv1.3 aktif" || echo "  [INFO]  TLSv1.3 tidak terdeteksi"
grep -m1 "least strength" tls.txt | sed 's/^[| _]*/  [INFO]  /' || true

echo "== 4. HTTP dialihkan ke HTTPS =="
r=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "http://$HOST/")
echo "  http:// -> $r"
[[ "$r" == 301\ https://* ]] && ok "redirect 301 ke HTTPS" || bad "HTTP tidak dialihkan ke HTTPS"

echo "== 5. Security header =="
hdr=$(curl -sI "https://$HOST/")
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy; do
  grep -qi "^$h:" <<<"$hdr" && ok "$h ada" || bad "$h tidak ada"
done
if [[ "$(grep -i '^server:' <<<"$hdr")" =~ [0-9] ]]; then bad "header Server membocorkan versi"; else ok "versi server disembunyikan"; fi

echo "== 6. Endpoint internal tidak terekspos =="
for path in /metrics /api/metrics; do
  body=$(curl -s "https://$HOST$path")
  if grep -q '^# HELP' <<<"$body"; then bad "$path membocorkan metrik Prometheus"; else ok "$path tidak terekspos"; fi
done

echo
if [ "$fail" -eq 0 ]; then echo "PERIMETER JARINGAN LULUS"; else echo "PERIMETER JARINGAN GAGAL"; fi
exit "$fail"

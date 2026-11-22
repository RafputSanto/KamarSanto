#!/bin/sh
# Membuat sertifikat HTTPS self-signed saat container pertama kali jalan.
# Kunci privat dibuat DI DALAM container, tidak pernah ada di repo maupun image.
set -e
CERT_DIR=/etc/nginx/certs
if [ ! -f "$CERT_DIR/server.crt" ]; then
  mkdir -p "$CERT_DIR"
  openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
    -keyout "$CERT_DIR/server.key" -out "$CERT_DIR/server.crt" \
    -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
  chmod 600 "$CERT_DIR/server.key"
  echo "Sertifikat self-signed dibuat di $CERT_DIR"
fi
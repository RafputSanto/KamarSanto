FROM nginxinc/nginx-unprivileged:alpine

# Sementara jadi root hanya untuk memasang paket & menyiapkan file
USER root
RUN apk upgrade --no-cache \
 && apk add --no-cache openssl \
 && rm -f /etc/nginx/conf.d/default.conf \
 && mkdir -p /etc/nginx/certs \
 && chown 101:101 /etc/nginx/certs
COPY kamar-santo.conf /etc/nginx/conf.d/kamar-santo.conf
COPY 10-selfsigned-cert.sh /docker-entrypoint.d/10-selfsigned-cert.sh
RUN sed -i 's/\r$//' /etc/nginx/conf.d/kamar-santo.conf /docker-entrypoint.d/10-selfsigned-cert.sh \
 && chmod +x /docker-entrypoint.d/10-selfsigned-cert.sh

# Kembali ke user non-root (CKV_DOCKER_3)
USER 101

EXPOSE 8080 8443

# Docker memeriksa kesehatan Nginx secara berkala (CKV_DOCKER_2)
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

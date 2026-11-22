FROM nginx:alpine

# openssl dipakai untuk membuat sertifikat self-signed saat container start
RUN apk add --no-cache openssl

# Ganti konfigurasi bawaan dengan milik kita
RUN rm /etc/nginx/conf.d/default.conf
COPY kamar-santo.conf /etc/nginx/conf.d/kamar-santo.conf
COPY 10-selfsigned-cert.sh /docker-entrypoint.d/10-selfsigned-cert.sh

# Buang akhir baris Windows (CR) lalu jadikan skrip bisa dieksekusi
RUN sed -i 's/\r$//' /etc/nginx/conf.d/kamar-santo.conf /docker-entrypoint.d/10-selfsigned-cert.sh \
 && chmod +x /docker-entrypoint.d/10-selfsigned-cert.sh

EXPOSE 80 443
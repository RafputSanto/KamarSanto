# ============ Tahap 1: BUILD (compile TypeScript -> JavaScript) ============
FROM node:24-alpine AS build
WORKDIR /app

# Salin daftar dependensi dulu, supaya layer npm ci bisa di-cache
COPY package.json package-lock.json ./
RUN npm ci

# Salin kode sumber lalu compile ke folder dist/
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ============ Tahap 2: RUNTIME (image akhir yang kecil) ============
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Hanya dependensi produksi (tanpa TypeScript, tsx, @types)
COPY package.json package-lock.json ./
RUN apk upgrade --no-cache \
 && npm ci --omit=dev \
 && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Ambil hasil compile dari tahap 1, kode .ts tidak ikut
COPY --from=build /app/dist ./dist

# Jalan sebagai user biasa, bukan root (Ancaman #15)
USER 1000:1000

EXPOSE 8080

# Docker mengecek kesehatan container secara berkala
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/api/health"]

CMD ["node", "dist/server.js"]

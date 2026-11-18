import 'dotenv/config';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Env ${name} belum di-set. Lihat backend/.env.example`);
  return v;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const config = {
  port: parseInt(process.env.PORT ?? '8080', 10),
  databaseUrl: required('DATABASE_URL'),
  sessionSecret: required('SESSION_SECRET'),
  nodeEnv,
  isProd: nodeEnv === 'production',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
};

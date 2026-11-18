import pino from 'pino';
import { config } from './config';

// Structured logging (JSON) — memudahkan agregasi ke SIEM/ELK di Fase 5.
export const logger = pino({
  level: config.isProd ? 'info' : 'debug',
});

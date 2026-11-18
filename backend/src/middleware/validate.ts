import { ZodSchema } from 'zod';
import { Request, Response, NextFunction } from 'express';

// Validasi skema input (Ancaman #3): request dengan bentuk tak sesuai ditolak 400.
export const validate =
  (schema: ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: 'Input tidak valid', details: result.error.flatten() });
    }
    req.body = result.data;
    next();
  };

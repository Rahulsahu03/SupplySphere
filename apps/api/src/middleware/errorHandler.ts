import { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { env } from '../config/env';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId || 'unknown';

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      requestId,
    });
  }

  // Handle Prisma known errors safely without leaking SQL or stack traces
  const prismaErr = err as { code?: string; message?: string };
  if (prismaErr?.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: { code: 'UNIQUE_CONSTRAINT', message: 'A record with this unique identifier already exists.' },
      requestId,
    });
  }
  if (prismaErr?.code === 'P2025') {
    return res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Referenced record was not found.' },
      requestId,
    });
  }
  if (prismaErr?.code === 'P2021') {
    return res.status(503).json({
      success: false,
      error: { code: 'SCHEMA_NOT_PUSHED', message: 'Database tables are not initialized. Run prisma db push and db:seed.' },
      requestId,
    });
  }
  if (prismaErr?.code === 'P1000' || prismaErr?.code === 'P1001' || prismaErr?.code === 'P1003') {
    return res.status(503).json({
      success: false,
      error: { code: 'DB_UNAVAILABLE', message: 'Database connection failed. Verify DATABASE_URL.' },
      requestId,
    });
  }

  logger.error('Unhandled API error', {
    requestId,
    path: req.path,
    method: req.method,
    error: err instanceof Error ? err.message : String(err),
    ...(env.NODE_ENV === 'development' && err instanceof Error ? { stack: err.stack } : {}),
  });

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
    },
    requestId,
  });
}

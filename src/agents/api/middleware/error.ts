/**
 * Error handling middleware
 */

import type { Request, Response, NextFunction } from 'express';
import { AuraError } from '@/agents/utils/errors';
import { logger } from '@/agents/utils/logger';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  logger.error('Request error', {
    error: err.message,
    path: req.path,
    method: req.method,
  });

  if (err instanceof AuraError) {
    return res.status(400).json(err.toJSON());
  }

  // Generic error
  res.status(500).json({
    name: 'InternalServerError',
    message: err.message,
    code: 'INTERNAL_SERVER_ERROR',
  });
}

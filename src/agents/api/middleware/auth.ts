/**
 * Authentication middleware
 *
 * TODO: Implement proper authentication
 */

import type { Request, Response, NextFunction } from 'express';

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // TODO: Implement authentication
  // For now, just pass through

  const apiKey = req.headers['x-api-key'];

  if (process.env.REQUIRE_AUTH === 'true') {
    if (!apiKey || apiKey !== process.env.API_KEY) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or missing API key',
      });
    }
  }

  next();
}

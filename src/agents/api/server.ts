/**
 * API Server
 *
 * Express server with SSE streaming support for agent interactions
 */

import { config } from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '@/agents/utils/logger';
import { errorHandler } from './middleware/error';
import { agentRouter } from './routes/agent';
import { indexRouter } from './routes/index';

// Load environment variables
config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/api/v1/agent', agentRouter);
app.use('/api/v1/index', indexRouter);
app.use('/ok', (req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// Health check
app.get('/ok', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling
app.use(errorHandler);

// Start server
export function startServer() {
  app.listen(PORT, () => {
    logger.info(`API server running on port ${PORT}`);
  });
}

// Export app for testing
export { app };

// Start the server
startServer();

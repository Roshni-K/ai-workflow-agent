/**
 * Agent routes
 *
 * Endpoints for agent chat and task management
 */

import express from 'express';
import type { Request, Response } from 'express';
import { streamQuery } from '@/agents/graphs/router';
import { generateId } from '@/agents/utils/helpers';

export const agentRouter = express.Router();

/**
 * POST /api/agent/chat
 *
 * Start a new agent conversation with SSE streaming
 */
agentRouter.post('/chat', async (req: Request, res: Response) => {
  const { query, threadId } = req.body;

  if (!query) {
    return res.status(400).json({ error: 'Query is required' });
  }

  const actualThreadId = threadId || generateId();

  // Set up SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    // Stream graph execution
    for await (const chunk of streamQuery(query, actualThreadId)) {
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    res.write(`data: ${JSON.stringify({ error: errorMsg })}\n\n`);
    res.end();
  }
});

/**
 * GET /api/agent/:threadId/status
 *
 * Get status of an agent task
 */
agentRouter.get('/:threadId/status', async (req: Request, res: Response) => {
  const { threadId } = req.params;

  // TODO: Implement status retrieval from checkpointer
  // const memoryService = new MemoryService();
  // const state = await memoryService.getState(threadId);

  res.json({
    threadId,
    status: 'Not implemented',
  });
});

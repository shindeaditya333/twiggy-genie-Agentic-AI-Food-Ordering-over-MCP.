import { Router } from 'express';
import { z } from 'zod';
import { runGenieTurn } from '../agent/genie.js';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const chatRouter = Router();

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  conversationId: z.string().optional(),
});

chatRouter.get('/conversations', requireAuth, async (req, res, next) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.userId },
      orderBy: { updatedAt: 'desc' },
      take: 25,
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations/:id', requireAuth, async (req, res, next) => {
  try {
    const conversation = await prisma.conversation.findUnique({
      where: { id: String(req.params.id) },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conversation) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Conversation not found' });
      return;
    }
    if (conversation.userId !== req.userId) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied' });
      return;
    }
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/chat', requireAuth, async (req, res, next) => {
  try {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const result = await runGenieTurn({
      userId: req.userId,
      message: parsed.data.message,
      conversationId: parsed.data.conversationId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/chat/stream', requireAuth, async (req, res) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSse = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runGenieTurn({
      userId: req.userId,
      message: parsed.data.message,
      conversationId: parsed.data.conversationId,
      onEvent: (ev) => {
        sendSse(ev.type, ev.data);
      },
    });
  } catch (err) {
    sendSse('error', {
      error: 'GENIE_ERROR',
      message: err instanceof Error ? err.message : 'Genie encountered an error.',
    });
  } finally {
    res.end();
  }
});


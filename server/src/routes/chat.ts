import { Router } from 'express';
import { prisma } from '../db';
import { asyncHandler, badRequest, notFound, unprocessable, HttpError } from '../http';
import { requireAuth } from '../auth';
import { chatDto } from '../dto';
import { moderateText } from '../moderation';
import { hub } from '../realtime/hub';

const router = Router();

/**
 * Rate limit: 5 messages per 10 seconds per user (in-memory; a Redis token
 * bucket would be the multi-instance upgrade).
 */
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10_000;
const hits = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

/** GET /api/matches/:id/chat -> recent messages */
router.get(
  '/:id/chat',
  asyncHandler(async (req, res) => {
    const messages = await prisma.chatMessage.findMany({
      where: { matchId: req.params.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: { select: { name: true } } },
    });
    res.json({ messages: messages.reverse().map(chatDto) });
  }),
);

/**
 * POST /api/matches/:id/chat { text }
 * 429 when rate limited, 422 when AI moderation blocks the message.
 */
router.post(
  '/:id/chat',
  requireAuth,
  asyncHandler(async (req, res) => {
    const text = String(req.body?.text ?? '').trim();
    if (!text) throw badRequest('text is required');
    if (text.length > 500) throw badRequest('text must be 500 characters or fewer');

    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');

    if (isRateLimited(req.user!.id)) {
      throw new HttpError(429, 'Rate limit exceeded: max 5 messages per 10 seconds');
    }

    const verdict = await moderateText(text);
    if (!verdict.allowed) {
      throw unprocessable(verdict.reason ?? 'Message blocked by moderation');
    }

    const saved = await prisma.chatMessage.create({
      data: { matchId: match.id, userId: req.user!.id, text },
      include: { user: { select: { name: true } } },
    });
    const dto = chatDto(saved);
    hub.emit(match.id, { type: 'chat', message: dto });
    res.status(201).json({ message: dto });
  }),
);

export default router;

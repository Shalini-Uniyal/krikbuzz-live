import { Router } from 'express';
import { prisma } from '../db';
import { asyncHandler, notFound } from '../http';
import { computeScorecard } from '../scorecard';
import { ballDto, matchDto } from '../dto';

const router = Router();

/** GET /api/matches -> { matches: [...] } */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const matches = await prisma.match.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ matches: matches.map(matchDto) });
  }),
);

/** GET /api/matches/:id -> { match, scorecard } (scorecard for the current cycle) */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');

    const balls = await prisma.ball.findMany({
      where: { matchId: match.id, cycle: match.cycle },
      orderBy: { seq: 'asc' },
    });
    const scorecard = computeScorecard(
      balls.map((b) => ({ innings: b.innings, legal: b.legal, runs: b.runs, wicket: b.wicket })),
    );
    const lastBall = balls[balls.length - 1];
    res.json({
      match: matchDto(match),
      scorecard,
      current: lastBall
        ? { innings: lastBall.innings, over: lastBall.over, seq: lastBall.seq }
        : { innings: 1, over: 0, seq: 0 },
    });
  }),
);

/**
 * GET /api/matches/:id/balls?since=<seq> -> { balls: [...] }
 * Every ball with seq strictly greater than `since`, in ascending seq order.
 */
router.get(
  '/:id/balls',
  asyncHandler(async (req, res) => {
    const sinceRaw = Number(req.query.since ?? 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;

    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');

    const balls = await prisma.ball.findMany({
      where: { matchId: match.id, seq: { gt: since } },
      orderBy: { seq: 'asc' },
      take: 10_000,
    });
    res.json({ balls: balls.map(ballDto), matchId: match.id, since });
  }),
);

export default router;

import { Router } from 'express';
import { prisma } from '../db';
import { asyncHandler, badRequest, conflict, notFound, HttpError } from '../http';
import { requireAuth } from '../auth';
import { bucketLabel, normalizeBucket } from '../buckets';
import { getLeaderboard, scoreOver } from '../services/predictions';

const router = Router();

const TOTAL_OVERS = 20;

/** GET /api/matches/:id/leaderboard -> { leaderboard: [...] } */
router.get(
  '/:id/leaderboard',
  asyncHandler(async (req, res) => {
    const leaderboard = await getLeaderboard(req.params.id);
    res.json({ leaderboard });
  }),
);

/** GET /api/matches/:id/predictions/mine -> the caller's predictions for this match */
router.get(
  '/:id/predictions/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const predictions = await prisma.prediction.findMany({
      where: { matchId: req.params.id, userId: req.user!.id },
      orderBy: [{ cycle: 'asc' }, { innings: 'asc' }, { over: 'asc' }],
    });
    res.json({
      predictions: predictions.map((p) => ({ ...p, bucketLabel: bucketLabel(p.bucket) })),
    });
  }),
);

/**
 * POST /api/matches/:id/predictions { innings, over, bucket }
 * One prediction per fan per over. Locked the moment the over starts.
 */
router.post(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');

    const bucketIndex = normalizeBucket(req.body?.bucket);
    if (bucketIndex === null) {
      throw badRequest('bucket must be one of: 0-5, 6-10, 11+ (or index 0/1/2)');
    }

    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    if (!Number.isInteger(innings) || innings < 1 || innings > 2) {
      throw badRequest('innings must be 1 or 2');
    }
    if (!Number.isInteger(over) || over < 0 || over >= TOTAL_OVERS) {
      throw badRequest(`over must be an integer between 0 and ${TOTAL_OVERS - 1}`);
    }

    const lastBall = await prisma.ball.findFirst({
      where: { matchId: match.id, cycle: match.cycle },
      orderBy: { seq: 'desc' },
    });
    const currentInnings = lastBall?.innings ?? 1;
    if (innings !== currentInnings && innings !== currentInnings + 1) {
      throw badRequest(`This match is currently in innings ${currentInnings}`);
    }

    // Locked as soon as any ball of this over has been bowled.
    const overStarted = await prisma.ball.findFirst({
      where: { matchId: match.id, cycle: match.cycle, innings, over },
      select: { seq: true },
    });
    if (overStarted) {
      throw new HttpError(409, 'Predictions for this over are locked (the over has started)');
    }

    try {
      const prediction = await prisma.prediction.create({
        data: {
          userId: req.user!.id,
          matchId: match.id,
          cycle: match.cycle,
          innings,
          over,
          bucket: bucketIndex,
        },
      });
      res.status(201).json({
        prediction: { ...prediction, bucketLabel: bucketLabel(prediction.bucket) },
        bucketLabel: bucketLabel(bucketIndex),
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        throw conflict('You have already predicted this over');
      }
      throw e;
    }
  }),
);

/** POST /api/matches/:id/predictions/rescore (admin) - re-score a completed over. */
router.post(
  '/:id/predictions/rescore',
  requireAuth,
  asyncHandler(async (req, res) => {
    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');
    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const result = await scoreOver(match.id, match.cycle, innings, over);
    res.json({ result });
  }),
);

export default router;

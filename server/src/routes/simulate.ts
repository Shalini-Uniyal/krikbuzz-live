import { Router } from 'express';
import { asyncHandler, badRequest, notFound } from '../http';
import { requireAdmin } from '../auth';
import { config } from '../config';
import { simulateOnce } from '../sim/simulator';
import { prisma } from '../db';

const router = Router();

/**
 * POST /api/matches/:id/simulate  (admin only)
 * Body: { count?: number } - forces N balls to be generated immediately.
 * The continuous simulator keeps running in the background regardless.
 */
router.post(
  '/:id/simulate',
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (req.params.id !== config.demoMatchId) {
      throw badRequest(`The simulator only drives the "${config.demoMatchId}" match`);
    }
    const match = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!match) throw notFound('Match not found');

    const count = Math.min(Math.max(1, Number(req.body?.count ?? 1) || 1), 50);
    await simulateOnce(count);
    res.json({ ok: true, simulated: count, seq: (await prisma.match.findUnique({ where: { id: req.params.id } }))?.seq });
  }),
);

export default router;

import { prisma } from '../db';
import { bucketForRuns, scorePrediction } from '../buckets';

/**
 * Prediction scoring + live leaderboard.
 *
 * A prediction is for the runs bucket of a specific over. It is scored the
 * moment that over completes:
 *   - 10 points for the exact bucket
 *   -  3 points for an adjacent bucket
 *   -  0 otherwise
 */

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  predictions: number;
  correct: number;
}

/** Live leaderboard: total points per fan for a match, highest first. */
export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const grouped = await prisma.prediction.groupBy({
    by: ['userId'],
    where: { matchId, scored: true },
    _sum: { points: true },
    _count: { _all: true },
  });
  if (grouped.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((g) => g.userId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.name]));

  return grouped
    .map((g) => ({
      userId: g.userId,
      name: nameById.get(g.userId) ?? 'Fan',
      points: g._sum.points ?? 0,
      predictions: g._count._all,
      correct: 0,
    }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

/**
 * Score every unscored prediction for a completed over.
 * Returns the number of predictions updated and the actual bucket.
 */
export async function scoreOver(
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
): Promise<{ actualBucket: number; overRuns: number; scored: number } | null> {
  const balls = await prisma.ball.findMany({
    where: { matchId, cycle, innings, over },
    select: { runs: true },
  });
  if (balls.length === 0) return null;

  const overRuns = balls.reduce((s, b) => s + b.runs, 0);
  const actualBucket = bucketForRuns(overRuns);

  const pending = await prisma.prediction.findMany({
    where: { matchId, cycle, innings, over, scored: false },
    select: { id: true, bucket: true },
  });
  for (const p of pending) {
    await prisma.prediction.update({
      where: { id: p.id },
      data: { points: scorePrediction(p.bucket, actualBucket), scored: true },
    });
  }
  return { actualBucket, overRuns, scored: pending.length };
}

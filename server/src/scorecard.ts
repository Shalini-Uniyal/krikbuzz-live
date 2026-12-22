/**
 * Pure scorecard maths - no DB, no IO. Unit-tested in src/__tests__/scorecard.test.ts.
 *
 * Cricket rules encoded here:
 *  - Overs count LEGAL deliveries only (wides / no-balls do not advance the over).
 *  - Over notation is `completedOvers.ballsIntoCurrentOver` (e.g. 3.4 = 3 overs + 4 balls).
 *  - Run rate = runs / overs (in overs, not balls), i.e. 6 * runs / legalBalls.
 */

export interface BallLike {
  innings: number;
  legal: boolean;
  runs: number;
  wicket: boolean;
}

export interface InningsScore {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface Scorecard {
  innings: InningsScore[];
  total: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
}

/** Convert a legal-ball count to cricket over notation, e.g. 22 -> "3.4". */
export function oversString(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

/** Run rate from runs and legal balls; 0 when no legal ball bowled yet. */
export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return round2((runs * 6) / legalBalls);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function scoreInnings(innings: number, balls: BallLike[]): InningsScore {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const b of balls) {
    runs += b.runs;
    if (b.wicket) wickets += 1;
    if (b.legal) legalBalls += 1;
  }
  return {
    innings,
    runs,
    wickets,
    legalBalls,
    overs: oversString(legalBalls),
    runRate: runRate(runs, legalBalls),
  };
}

/** Full scorecard (all innings) plus a combined total, computed from raw balls. */
export function computeScorecard(balls: BallLike[]): Scorecard {
  const byInnings = new Map<number, BallLike[]>();
  for (const b of balls) {
    const arr = byInnings.get(b.innings) ?? [];
    arr.push(b);
    byInnings.set(b.innings, arr);
  }
  const innings = [...byInnings.keys()]
    .sort((a, b) => a - b)
    .map((i) => scoreInnings(i, byInnings.get(i)!));

  const totalRuns = innings.reduce((s, i) => s + i.runs, 0);
  const totalWickets = innings.reduce((s, i) => s + i.wickets, 0);
  const totalLegal = innings.reduce((s, i) => s + i.legalBalls, 0);

  return {
    innings,
    total: {
      runs: totalRuns,
      wickets: totalWickets,
      legalBalls: totalLegal,
      overs: oversString(totalLegal),
      runRate: runRate(totalRuns, totalLegal),
    },
  };
}

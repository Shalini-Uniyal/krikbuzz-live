import { prisma } from '../db';
import { config } from '../config';
import { hub } from '../realtime/hub';
import { ballMessage } from '../protocol';
import { triggerCommentary, generateInningsSummary } from '../services/commentary';
import { scoreOver } from '../services/predictions';

/**
 * Deterministic-enough demo match simulator.
 *
 * Drives match id "demo" forever: at least one ball every BALL_INTERVAL_MS (default
 * 2500ms, contract asks <= 3000ms). Each ball gets a monotonically increasing `seq`
 * (atomic increment on the match row) so replay-by-seq always works.
 *
 * It plays a T20 (2 innings x 20 overs, 10 wickets), then loops into a new "cycle"
 * and keeps going, so the match is always live.
 */

const BATTERS = [
  'R Sharma', 'S Gill', 'V Kohli', 'S Iyer', 'K Rahul', 'H Pandya',
  'R Jadeja', 'A Patel', 'K Yadav', 'J Bumrah', 'M Siraj',
];
const BOWLERS = ['S Ali', 'J Bumrah', 'K Yadav', 'R Jadeja', 'M Siraj', 'A Patel'];
const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out', 'stumped'];

// Weighted run outcomes (dots and singles most common, boundaries next).
const RUN_CHOICES = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 4, 6, 6];

const TOTAL_OVERS = 20;
const MAX_WICKETS = 10;
const MAX_LEGAL_BALLS = TOTAL_OVERS * 6;

interface SimState {
  cycle: number;
  innings: number;
  legal: number;
  runs: number;
  wickets: number;
}

let state: SimState = { cycle: 1, innings: 1, legal: 0, runs: 0, wickets: 0 };
let timer: NodeJS.Timeout | null = null;
let ticking = false;

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const chance = (p: number): boolean => Math.random() < p;

/** Rebuild in-memory state from the DB (survives restarts). */
export async function loadState(): Promise<void> {
  const match = await prisma.match.findUnique({ where: { id: config.demoMatchId } });
  if (!match) {
    state = { cycle: 1, innings: 1, legal: 0, runs: 0, wickets: 0 };
    return;
  }
  const balls = await prisma.ball.findMany({
    where: { matchId: config.demoMatchId, cycle: match.cycle },
    select: { innings: true, legal: true, runs: true, wicket: true },
    orderBy: { seq: 'asc' },
  });
  const innings = balls.length ? balls[balls.length - 1].innings : 1;
  const forInnings = balls.filter((b) => b.innings === innings);
  state = {
    cycle: match.cycle,
    innings,
    legal: forInnings.filter((b) => b.legal).length,
    runs: forInnings.reduce((s, b) => s + b.runs, 0),
    wickets: forInnings.filter((b) => b.wicket).length,
  };
}

/** Current live state (used by tests / diagnostics). */
export function currentState(): SimState {
  return { ...state };
}

async function rollOverInnings(): Promise<void> {
  await generateInningsSummary(config.demoMatchId, state.cycle, state.innings).catch(() => undefined);
  hub.emit(config.demoMatchId, {
    type: 'innings_end',
    innings: state.innings,
    cycle: state.cycle,
    runs: state.runs,
    wickets: state.wickets,
  });

  if (state.innings === 1) {
    state = { cycle: state.cycle, innings: 2, legal: 0, runs: 0, wickets: 0 };
    hub.emit(config.demoMatchId, { type: 'innings_start', innings: 2, cycle: state.cycle });
  } else {
    const next = state.cycle + 1;
    state = { cycle: next, innings: 1, legal: 0, runs: 0, wickets: 0 };
    await prisma.match.update({
      where: { id: config.demoMatchId },
      data: { cycle: next, status: 'live' },
    });
    hub.emit(config.demoMatchId, { type: 'new_cycle', cycle: next });
  }
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const match = await prisma.match.findUnique({ where: { id: config.demoMatchId } });
    if (!match) return;
    if (state.cycle !== match.cycle) state.cycle = match.cycle;

    if (state.legal >= MAX_LEGAL_BALLS || state.wickets >= MAX_WICKETS) {
      await rollOverInnings();
      return;
    }

    const overIndex = Math.floor(state.legal / 6);
    const strikerIdx = Math.min(BATTERS.length - 1, (state.innings - 1) * 6 + (overIndex % 6));
    const batter = BATTERS[strikerIdx];
    const bowler = BOWLERS[overIndex % BOWLERS.length];

    let legal = true;
    let extras = 0;
    let runs = 0;
    let wicket = false;
    let wicketType: string | null = null;

    if (chance(0.06)) {
      // Wide / no-ball: not a legal delivery, over does not advance.
      legal = false;
      extras = 1;
      runs = 1 + (chance(0.3) ? Math.floor(Math.random() * 4) : 0);
    } else if (chance(0.05)) {
      wicket = true;
      wicketType = pick(WICKET_TYPES);
      runs = 0;
    } else {
      runs = pick(RUN_CHOICES);
    }

    const ballInOver = (state.legal % 6) + 1;

    // Atomic, monotonic sequence number.
    const updated = await prisma.match.update({
      where: { id: config.demoMatchId },
      data: { seq: { increment: 1 } },
      select: { seq: true },
    });
    const seq = updated.seq;

    const ball = await prisma.ball.create({
      data: {
        matchId: config.demoMatchId,
        seq,
        cycle: state.cycle,
        innings: state.innings,
        over: overIndex,
        ballInOver,
        legal,
        runs,
        extras,
        wicket,
        wicketType,
        batter,
        bowler,
      },
    });

    // 1) Fan out the ball immediately.
    hub.emit(config.demoMatchId, ballMessage(ball));

    // 2) Commentary is fire-and-forget: it must never delay the live feed.
    triggerCommentary(config.demoMatchId, {
      seq,
      innings: state.innings,
      over: overIndex,
      ballInOver,
      legal,
      runs,
      extras,
      wicket,
      wicketType,
      batter,
      bowler,
    });

    // 3) Advance counters.
    if (legal) state.legal += 1;
    state.runs += runs;
    if (wicket) state.wickets += 1;

    // 4) If the over just completed, score the predictions made for it.
    if (legal && ballInOver === 6) {
      const result = await scoreOver(config.demoMatchId, state.cycle, state.innings, overIndex);
      if (result) {
        hub.emit(config.demoMatchId, {
          type: 'over_complete',
          innings: state.innings,
          over: overIndex,
          runs: result.overRuns,
          bucket: result.actualBucket,
        });
        hub.emit(config.demoMatchId, { type: 'leaderboard_updated' });
      }
    }
  } catch (e) {
    console.warn('[sim] tick failed:', (e as Error).message);
  } finally {
    ticking = false;
  }
}

export async function startSimulator(): Promise<void> {
  await loadState();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    void tick();
  }, config.ballIntervalMs);
  console.log(`[sim] simulator running for match "${config.demoMatchId}" every ${config.ballIntervalMs}ms`);
}

export function stopSimulator(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Force one or more balls immediately (used by the admin simulate endpoint). */
export async function simulateOnce(count = 1): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }
}

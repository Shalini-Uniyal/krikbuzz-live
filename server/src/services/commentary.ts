import { prisma } from '../db';
import { hub } from '../realtime/hub';
import { llmComplete, type LlmMessage } from '../llm';

/**
 * One line of AI commentary per ball.
 *
 * CRITICAL: this is fire-and-forget. The simulator broadcasts the ball and
 * returns immediately; commentary is generated asynchronously and pushed later
 * as a separate `{type:"commentary"}` event. LLM latency therefore never blocks
 * the live feed.
 */

export interface CommentaryInput {
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runs: number;
  extras: number;
  wicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
}

export function triggerCommentary(matchId: string, ball: CommentaryInput): void {
  void generateCommentary(matchId, ball);
}

export async function generateCommentary(matchId: string, ball: CommentaryInput): Promise<void> {
  const facts = {
    n: ball.seq,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    legal: ball.legal,
    extras: ball.extras,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
  };
  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        '[TASK:commentary]\nYou are a live cricket commentator. Write ONE short, punchy ' +
        'sentence (max 15 words) for this delivery. Use ONLY the given facts. No emojis, ' +
        'no markdown, no invented statistics.',
    },
    { role: 'user', content: `FACTS:${JSON.stringify(facts)}\nDescribe this delivery.` },
  ];

  try {
    const text = (await llmComplete(messages, { maxTokens: 40, temperature: 0.8 })).trim();
    if (!text) return;
    await prisma.ball.update({
      where: { matchId_seq: { matchId, seq: ball.seq } },
      data: { commentary: text },
    });
    hub.emit(matchId, { type: 'commentary', seq: ball.seq, text });
  } catch (e) {
    // Never let commentary failures affect the live match.
    console.warn('[commentary] failed:', (e as Error).message);
  }
}

/** AI innings summary with 3 highlights, generated when an innings ends. */
export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: number,
): Promise<void> {
  const balls = await prisma.ball.findMany({ where: { matchId, cycle, innings } });
  if (balls.length === 0) return;

  const runs = balls.reduce((s, b) => s + b.runs, 0);
  const wickets = balls.filter((b) => b.wicket).length;
  const legalBalls = balls.filter((b) => b.legal).length;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const boundaries = balls.filter((b) => b.runs === 4 || b.runs === 6).length;

  const facts = {
    headline: `Innings ${innings} finished on ${runs}/${wickets} in ${overs} overs.`,
    runs,
    wickets,
    overs,
    boundaries,
    highlights: [
      `${boundaries} boundaries hit.`,
      `${wickets} wickets fell in ${overs} overs.`,
      `Run rate ${legalBalls > 0 ? ((runs * 6) / legalBalls).toFixed(2) : '0.00'}.`,
    ],
  };
  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        '[TASK:innings-summary]\nYou are a cricket analyst. Write a 2-sentence innings ' +
        'summary followed by exactly 3 short highlights. Use ONLY these facts.',
    },
    { role: 'user', content: `FACTS:${JSON.stringify(facts)}\nWrite the summary.` },
  ];

  try {
    const text = (await llmComplete(messages, { maxTokens: 160, temperature: 0.6 })).trim();
    const summary = text || facts.headline;
    hub.emit(matchId, {
      type: 'innings_summary',
      innings,
      cycle,
      summary,
      highlights: facts.highlights,
      stats: { runs, wickets, overs },
    });
  } catch (e) {
    console.warn('[innings-summary] failed:', (e as Error).message);
  }
}

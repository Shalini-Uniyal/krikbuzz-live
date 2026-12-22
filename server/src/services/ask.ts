import { prisma } from '../db';
import { computeScorecard } from '../scorecard';
import { getLeaderboard } from './predictions';
import { llmComplete, type LlmMessage } from '../llm';

/**
 * "Ask the match" - grounded Q&A over stored match data.
 *
 * Anti-hallucination design (three layers):
 *   1. We FIRST compute the answer deterministically from the DB (SQL over stored balls).
 *   2. The LLM only re-phrases the computed facts; it is told to use nothing else.
 *   3. Every number in the LLM's reply is verified against the facts. If a single
 *      number is not present in the facts, we discard the LLM text and return the
 *      deterministic answer instead. Numbers are therefore never invented.
 *
 * If the question matches no known intent, we refuse instead of guessing.
 */

export interface AskResult {
  answer: string;
  grounded: boolean;
  intent: string;
}

const REFUSAL =
  "I can only answer questions about this match's score, players, wickets, overs, " +
  'run rate, boundaries and the leaderboard, using the data I have stored.';

function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) || []).map((n) => n);
}

/** True when every number in `answer` also appears in the facts blob. */
function isGrounded(answer: string, factsBlob: string): boolean {
  return numbersIn(answer).every((n) => factsBlob.includes(n));
}

export async function answerQuestion(matchId: string, question: string): Promise<AskResult> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    return { answer: "I don't have a match with that id.", grounded: true, intent: 'none' };
  }

  const balls = await prisma.ball.findMany({
    where: { matchId, cycle: match.cycle },
    orderBy: { seq: 'asc' },
  });
  const scorecard = computeScorecard(
    balls.map((b) => ({ innings: b.innings, legal: b.legal, runs: b.runs, wicket: b.wicket })),
  );

  const batterRuns = new Map<string, number>();
  const bowlerWickets = new Map<string, number>();
  let fours = 0;
  let sixes = 0;
  for (const b of balls) {
    batterRuns.set(b.batter, (batterRuns.get(b.batter) ?? 0) + b.runs);
    if (b.wicket) bowlerWickets.set(b.bowler, (bowlerWickets.get(b.bowler) ?? 0) + 1);
    if (b.runs === 4) fours += 1;
    if (b.runs === 6) sixes += 1;
  }
  const topBatter = [...batterRuns.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['-', 0];
  const topBowler = [...bowlerWickets.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['-', 0];

  const leaderboard = await getLeaderboard(matchId);
  const leader = leaderboard[0];

  const lastBall = balls[balls.length - 1];
  const total = scorecard.total;
  const inn2 = scorecard.innings.find((i) => i.innings === 2);

  const facts = {
    match: `${match.teamA} vs ${match.teamB}`,
    innings1: scorecard.innings.find((i) => i.innings === 1) ?? null,
    innings2: inn2 ?? null,
    totalRuns: total.runs,
    totalWickets: total.wickets,
    overs: total.overs,
    runRate: total.runRate,
    topScorer: { name: topBatter[0], runs: topBatter[1] },
    topWicketTaker: { name: topBowler[0], wickets: topBowler[1] },
    fours,
    sixes,
    leaderboardTop: leader ? { name: leader.name, points: leader.points } : null,
    currentInnings: lastBall?.innings ?? 1,
    currentOver: lastBall?.over ?? 0,
  };

  const q = question.toLowerCase();
  let answerHint = '';
  let intent = '';

  if (/top\s*scorer|most\s*runs|highest\s*scorer|leading\s*run/.test(q)) {
    intent = 'top-scorer';
    answerHint = `The top scorer is ${facts.topScorer.name} with ${facts.topScorer.runs} runs.`;
  } else if (/top\s*wicket|most\s*wicket|best\s*bowler|leading\s*wicket/.test(q)) {
    intent = 'top-wicket-taker';
    answerHint = `The top wicket-taker is ${facts.topWicketTaker.name} with ${facts.topWicketTaker.wickets} wickets.`;
  } else if (/run\s*rate/.test(q)) {
    intent = 'run-rate';
    answerHint = `The current run rate is ${facts.runRate}.`;
  } else if (/\bovers?\b/.test(q)) {
    intent = 'overs';
    answerHint = `The match is at ${facts.overs} overs.`;
  } else if (/\bsixes?\b/.test(q)) {
    intent = 'sixes';
    answerHint = `There have been ${facts.sixes} sixes so far.`;
  } else if (/\bfours?\b|boundar/.test(q)) {
    intent = 'fours';
    answerHint = `There have been ${facts.fours} fours so far.`;
  } else if (/leaderboard|top\s*predict|most\s*points|leading\s*predict/.test(q)) {
    intent = 'leaderboard';
    answerHint = facts.leaderboardTop
      ? `${facts.leaderboardTop.name} leads the prediction leaderboard with ${facts.leaderboardTop.points} points.`
      : 'Nobody has scored prediction points yet.';
  } else if (/who.*(win|lead)|winning|leading/.test(q)) {
    intent = 'who-leading';
    if (inn2) {
      const leaderInn = inn2.runs >= (facts.innings1?.runs ?? 0) ? 'the chasing side' : 'the side batting first';
      answerHint = `After ${facts.overs} overs, the total is ${facts.totalRuns}/${facts.totalWickets}; ${leaderInn} is ahead.`;
    } else {
      answerHint = `The batting side is ${facts.totalRuns}/${facts.totalWickets} after ${facts.overs} overs.`;
    }
  } else if (/wicket/.test(q)) {
    intent = 'wickets';
    answerHint = `There have been ${facts.totalWickets} wickets so far.`;
  } else if (/score|total|how\s*many\s*runs|runs/.test(q)) {
    intent = 'score';
    answerHint = `The total is ${facts.totalRuns}/${facts.totalWickets} after ${facts.overs} overs.`;
  }

  if (!intent) {
    return { answer: REFUSAL, grounded: true, intent: 'refused' };
  }

  const factsBlob = JSON.stringify({ ...facts, answer_hint: answerHint });
  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        '[TASK:grounded-qa]\nYou are a cricket match assistant. Answer the question in ONE ' +
        'short sentence using ONLY the numbers and names in FACTS. Never invent a number. ' +
        'If FACTS cannot answer it, say you do not have that data.',
    },
    { role: 'user', content: `FACTS:${factsBlob}\nQUESTION:${question}` },
  ];

  let answer = answerHint;
  let grounded = true;
  try {
    const text = (await llmComplete(messages, { maxTokens: 60, temperature: 0.2 })).trim();
    if (text && isGrounded(text, factsBlob)) {
      answer = text;
    } else if (text) {
      // LLM drifted from the facts -> fall back to the deterministic answer.
      grounded = false;
      answer = answerHint;
    }
  } catch {
    answer = answerHint;
  }

  return { answer, grounded, intent };
}

import type { BallDto, InningsScore, Scorecard } from '../types';

/** Cricket over notation from a legal-ball count, e.g. 22 -> "3.4". */
export function oversString(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round(((runs * 6) / legalBalls) * 100) / 100;
}

/** The next over index a fan should predict (matches the server's "next over" logic). */
export function nextOverIndex(legalBalls: number): number {
  return Math.ceil(legalBalls / 6);
}

/** Per-innings running totals the live hook accumulates as balls arrive. */
export interface InningsAcc {
  runs: number;
  wickets: number;
  legalBalls: number;
}

/** Derive the wire-format scorecard from raw per-innings accumulators. */
export function computeScorecardFromAcc(acc: Record<number, InningsAcc>): Scorecard {
  const innings: InningsScore[] = Object.keys(acc)
    .map(Number)
    .sort((a, b) => a - b)
    .map((inn) => {
      const a = acc[inn];
      return {
        innings: inn,
        runs: a.runs,
        wickets: a.wickets,
        legalBalls: a.legalBalls,
        overs: oversString(a.legalBalls),
        runRate: runRate(a.runs, a.legalBalls),
      };
    });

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

export const BUCKET_LABELS = ['0-5', '6-10', '11+'] as const;

export function bucketLabel(index: number): string {
  return BUCKET_LABELS[index] ?? String(index);
}

/** Short label for a delivery, e.g. "W", "4", "6", "wd", "1". */
export function ballChip(b: BallDto): { label: string; tone: string } {
  if (b.wicket) return { label: 'W', tone: 'bg-rose-500/20 text-rose-300 ring-rose-500/40' };
  if (!b.legal) return { label: b.extras ? 'wd' : 'nb', tone: 'bg-amber-500/20 text-amber-300 ring-amber-500/40' };
  if (b.runs === 6) return { label: '6', tone: 'bg-violet-500/20 text-violet-300 ring-violet-500/40' };
  if (b.runs === 4) return { label: '4', tone: 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/40' };
  return { label: String(b.runs), tone: 'bg-slate-600/30 text-slate-200 ring-slate-500/40' };
}

export function formatTime(iso: string | number | Date): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

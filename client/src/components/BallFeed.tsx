import { ballChip } from '../lib/cricket';
import type { BallDto } from '../types';
import { Card, Empty } from './ui';

export function BallFeed({ balls }: { balls: BallDto[] }) {
  const recent = [...balls].reverse();
  return (
    <Card
      title="Ball by ball"
      right={<span className="text-[11px] text-slate-500">{balls.length} recent</span>}
    >
      {recent.length === 0 ? (
        <Empty title="Waiting for the first ball" hint="The feed updates automatically." />
      ) : (
        <ol className="max-h-[22rem] space-y-2 overflow-y-auto pr-1" aria-live="polite" aria-relevant="additions">
          {recent.map((b) => {
            const chip = ballChip(b);
            return (
              <li
                key={b.seq}
                className="animate-pop rounded-xl border border-slate-800/70 bg-pitch-900/60 px-3 py-2"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-1 ${chip.tone}`}
                    aria-label={b.wicket ? 'wicket' : `${b.runs} runs`}
                  >
                    {chip.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-slate-400">
                      <span className="font-semibold tabular-nums text-slate-300">
                        {b.over}.{b.ballInOver}
                      </span>{' '}
                      {b.bowler} to {b.batter}
                      {b.wicket && <span className="ml-2 text-rose-300">{b.wicketType}</span>}
                      {!b.legal && <span className="ml-2 text-amber-300">extra +{b.extras}</span>}
                    </p>
                    {b.commentary ? (
                      <p className="mt-0.5 truncate text-[13px] text-sky-200/90">{b.commentary}</p>
                    ) : (
                      <p className="mt-0.5 text-[13px] italic text-slate-600">AI commentary…</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

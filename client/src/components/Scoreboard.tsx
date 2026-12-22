import type { ConnState } from '../hooks/useMatchLive';
import type { MatchDto, Scorecard } from '../types';
import { Badge, Card } from './ui';

function ConnPill({ conn }: { conn: ConnState }) {
  if (conn === 'live')
    return (
      <Badge tone="green">
        <span className="h-1.5 w-1.5 animate-pulseRing rounded-full bg-emerald-400" aria-hidden />
        LIVE
      </Badge>
    );
  if (conn === 'reconnecting') return <Badge tone="amber">Reconnecting…</Badge>;
  if (conn === 'error') return <Badge tone="rose">Offline</Badge>;
  return <Badge tone="slate">Connecting…</Badge>;
}

export function Scoreboard({
  match,
  scorecard,
  currentInnings,
  conn,
  batter,
  bowler,
}: {
  match: MatchDto | null;
  scorecard: Scorecard;
  currentInnings: number;
  conn: ConnState;
  batter?: string;
  bowler?: string;
}) {
  const live = scorecard.innings.find((i) => i.innings === currentInnings);
  const first = scorecard.innings.find((i) => i.innings === 1);
  const second = scorecard.innings.find((i) => i.innings === 2);

  return (
    <Card
      title={match ? `${match.teamA} vs ${match.teamB}` : 'Live match'}
      right={<ConnPill conn={conn} />}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2">
            <span
              className="text-4xl font-black tabular-nums text-white"
              aria-label={`Score ${live?.runs ?? 0} for ${live?.wickets ?? 0}`}
            >
              {live?.runs ?? 0}
              <span className="text-2xl text-slate-400">/{live?.wickets ?? 0}</span>
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Innings {currentInnings} · {live?.overs ?? '0.0'} ov
          </p>
        </div>
        <dl className="text-right text-sm">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-500">Run rate</dt>
            <dd className="font-semibold tabular-nums text-slate-200">
              {live?.runRate?.toFixed(2) ?? '0.00'}
            </dd>
          </div>
        </dl>
      </div>

      {(batter || bowler) && (
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          {batter && (
            <span>
              <span className="text-slate-500">Batting:</span> {batter}
            </span>
          )}
          {bowler && (
            <span>
              <span className="text-slate-500">Bowling:</span> {bowler}
            </span>
          )}
        </p>
      )}

      {second && (
        <p className="mt-2 border-t border-slate-800/70 pt-2 text-xs text-slate-400">
          Innings 1: {first?.runs ?? 0}/{first?.wickets ?? 0} ({first?.overs ?? '0.0'}) · Innings 2:{' '}
          {second.runs}/{second.wickets} ({second.overs})
        </p>
      )}
    </Card>
  );
}

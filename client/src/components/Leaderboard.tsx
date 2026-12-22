import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { LeaderboardRow, User } from '../types';
import { Card, Empty, ErrorBox, Spinner } from './ui';

export function Leaderboard({
  matchId,
  leaderboardTick,
  user,
}: {
  matchId: string;
  leaderboardTick: number;
  user: User | null;
}) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { leaderboard } = await api.leaderboard(matchId);
      setRows(leaderboard);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the leaderboard');
    }
  }, [matchId]);

  useEffect(() => {
    void load();
  }, [load, leaderboardTick]);

  return (
    <Card title="Leaderboard" right={<span className="text-[11px] text-slate-500">live</span>}>
      {error ? (
        <ErrorBox message={error} onRetry={() => void load()} />
      ) : rows === null ? (
        <Spinner label="Loading leaderboard…" />
      ) : rows.length === 0 ? (
        <Empty title="No scores yet" hint="Points appear after each over is scored." />
      ) : (
        <ol className="space-y-1">
          {rows.map((r, i) => {
            const isMe = user?.id === r.userId;
            return (
              <li
                key={r.userId}
                className={`flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm ${
                  isMe ? 'bg-sky-500/10 ring-1 ring-sky-500/30' : 'bg-pitch-900/50'
                }`}
              >
                <span
                  className={`w-5 text-center text-xs font-bold tabular-nums ${
                    i === 0 ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-200">
                  {r.name}
                  {isMe && <span className="ml-1 text-[11px] text-sky-300">(you)</span>}
                </span>
                <span className="text-[11px] text-slate-500">
                  {r.correct}/{r.predictions}
                </span>
                <span className="w-12 text-right font-bold tabular-nums text-emerald-300">
                  {r.points}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

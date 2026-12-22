import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { BUCKET_LABELS, bucketLabel, nextOverIndex } from '../lib/cricket';
import type { PredictionRecord, User } from '../types';
import { Badge, Card, Empty, ErrorBox, Spinner } from './ui';

export function Predictions({
  matchId,
  user,
  currentInnings,
  legalBalls,
  leaderboardTick,
  onNeedAuth,
  onScored,
}: {
  matchId: string;
  user: User | null;
  currentInnings: number;
  legalBalls: number;
  leaderboardTick: number;
  onNeedAuth: () => void;
  onScored: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<PredictionRecord[] | null>(null);
  const [loading, setLoading] = useState(false);

  const over = nextOverIndex(legalBalls);

  const load = useCallback(async () => {
    if (!user) {
      setMine(null);
      return;
    }
    setLoading(true);
    try {
      const { predictions } = await api.myPredictions(matchId);
      setMine(predictions);
    } catch {
      setMine([]);
    } finally {
      setLoading(false);
    }
  }, [matchId, user]);

  useEffect(() => {
    void load();
  }, [load, leaderboardTick]);

  const submit = async (bucket: number) => {
    if (!user) {
      onNeedAuth();
      return;
    }
    setSelected(bucket);
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.predict(matchId, currentInnings, over, bucket);
      setMessage(`Prediction locked in for over ${over + 1}: ${bucketLabel(bucket)} runs.`);
      void load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(e.message);
      } else if (e instanceof ApiError && e.status === 401) {
        onNeedAuth();
      } else {
        setError(e instanceof Error ? e.message : 'Could not save your prediction');
      }
      void load();
    } finally {
      setBusy(false);
    }
  };

  const alreadyThisOver = mine?.some(
    (p) => p.innings === currentInnings && p.over === over,
  );

  return (
    <Card
      title="Predict next over"
      right={<span className="text-[11px] text-slate-500">Over {over + 1}</span>}
    >
      {!user ? (
        <div className="py-2">
          <Empty title="Log in to play" hint="Predict the runs off each over and climb the leaderboard." />
          <button
            type="button"
            onClick={onNeedAuth}
            className="mx-auto block rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            Log in / Sign up
          </button>
        </div>
      ) : (
        <>
          <p className="mb-2 text-xs text-slate-400">
            How many runs will come off over {over + 1}? Exact bucket = 10 pts, adjacent = 3 pts.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {BUCKET_LABELS.map((label, index) => (
              <button
                key={label}
                type="button"
                disabled={busy || alreadyThisOver}
                onClick={() => void submit(index)}
                aria-pressed={selected === index}
                className={`rounded-xl px-2 py-3 text-center text-sm font-bold ring-1 transition ${
                  selected === index
                    ? 'bg-sky-500 text-slate-950 ring-sky-400'
                    : 'bg-pitch-900 text-slate-200 ring-slate-700 hover:bg-pitch-800'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {label}
              </button>
            ))}
          </div>

          {alreadyThisOver && (
            <p className="mt-2 text-xs text-emerald-300">You've already predicted over {over + 1}.</p>
          )}
          {message && !alreadyThisOver && <p className="mt-2 text-xs text-emerald-300">{message}</p>}
          {error && (
            <div className="mt-2">
              <ErrorBox message={error} />
            </div>
          )}

          <div className="mt-3 border-t border-slate-800/70 pt-2">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Your predictions
            </h3>
            {loading && mine === null ? (
              <Spinner label="Loading your picks…" />
            ) : !mine || mine.length === 0 ? (
              <Empty title="No predictions yet" hint="Your picks and points show up here." />
            ) : (
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {[...mine].reverse().slice(0, 12).map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-pitch-900/60 px-2 py-1 text-xs"
                  >
                    <span className="text-slate-400">
                      Inn {p.innings} · Over {p.over + 1} · {bucketLabel(p.bucket)}
                    </span>
                    {p.scored ? (
                      <Badge tone={p.points && p.points > 0 ? 'green' : 'slate'}>{p.points ?? 0} pts</Badge>
                    ) : (
                      <Badge tone="amber">pending</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              void load();
              onScored();
            }}
            className="mt-2 text-[11px] text-slate-500 underline hover:text-slate-300"
          >
            Refresh my points
          </button>
        </>
      )}
    </Card>
  );
}

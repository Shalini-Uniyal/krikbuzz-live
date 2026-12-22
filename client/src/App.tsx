import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { AskMatch } from './components/AskMatch';
import { AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { Chat } from './components/Chat';
import { Leaderboard } from './components/Leaderboard';
import { Predictions } from './components/Predictions';
import { Scoreboard } from './components/Scoreboard';
import { Badge, Card, ErrorBox } from './components/ui';
import { useAuth } from './hooks/useAuth';
import { useMatchLive } from './hooks/useMatchLive';

const MATCH_ID = 'demo';
type Tab = 'match' | 'predict' | 'chat' | 'ask';

const TABS: { id: Tab; label: string }[] = [
  { id: 'match', label: 'Match' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

export default function App() {
  const auth = useAuth();
  const live = useMatchLive(MATCH_ID);
  const [tab, setTab] = useState<Tab>('match');
  const [authOpen, setAuthOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [summaryDismissed, setSummaryDismissed] = useState(false);
  const [matchMeta, setMatchMeta] = useState<{ teamA: string; teamB: string; venue: string | null } | null>(
    null,
  );

  // Fetch lightweight match meta once (teams/venue) for the header.
  useEffect(() => {
    let cancelled = false;
    api
      .match(MATCH_ID)
      .then(({ match }) => {
        if (!cancelled) setMatchMeta({ teamA: match.teamA, teamB: match.teamB, venue: match.venue });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const lastBall = live.balls[live.balls.length - 1];
  const latestEvent = live.events[0];
  const tick = live.leaderboardTick + refreshTick;

  const meta = useMemo(
    () =>
      matchMeta
        ? {
            id: MATCH_ID,
            name: `${matchMeta.teamA} vs ${matchMeta.teamB}`,
            teamA: matchMeta.teamA,
            teamB: matchMeta.teamB,
            venue: matchMeta.venue,
            status: 'live',
            cycle: live.cycle,
            seq: live.lastSeq,
          }
        : null,
    [matchMeta, live.cycle, live.lastSeq],
  );

  const openAuth = () => setAuthOpen(true);

  return (
    <div className="min-h-full pb-20 lg:pb-6">
      {/* Screen-reader live announcer */}
      <p className="sr-only" aria-live="assertive" aria-atomic="true">
        {latestEvent?.text ?? ''}
      </p>

      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-pitch-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-lg font-black tracking-tight text-white">
              Krik<span className="text-sky-400">buzz</span>
            </span>
            <span className="hidden text-[11px] text-slate-500 sm:inline">Live match centre</span>
          </div>
          <div className="flex items-center gap-2">
            {auth.user ? (
              <>
                <Badge tone={auth.user.role === 'admin' ? 'amber' : 'sky'}>{auth.user.role}</Badge>
                <span className="max-w-[8rem] truncate text-sm text-slate-300">{auth.user.name}</span>
                <button
                  type="button"
                  onClick={auth.logout}
                  className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  Log out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openAuth}
                className="rounded-xl bg-sky-500 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Log in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
        {live.error ? (
          <div className="lg:col-span-2">
            <ErrorBox message={live.error} onRetry={() => window.location.reload()} />
          </div>
        ) : null}

        {/* Left column: match */}
        <div className={`space-y-4 ${tab === 'match' ? '' : 'hidden'} lg:block`}>
          <Scoreboard
            match={meta}
            scorecard={live.scorecard}
            currentInnings={live.currentInnings}
            conn={live.conn}
            batter={lastBall?.batter}
            bowler={lastBall?.bowler}
          />

          {live.summary && !summaryDismissed && (
            <Card
              title={`Innings ${live.summary.innings} summary`}
              right={
                <button
                  type="button"
                  onClick={() => setSummaryDismissed(true)}
                  aria-label="Dismiss summary"
                  className="text-slate-500 hover:text-white"
                >
                  ✕
                </button>
              }
            >
              <p className="text-sm text-sky-100">{live.summary.summary}</p>
              <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs text-slate-400">
                {live.summary.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </Card>
          )}

          {latestEvent && (
            <div
              className={`rounded-xl border px-3 py-2 text-sm ${
                latestEvent.tone === 'wicket'
                  ? 'border-rose-900/60 bg-rose-950/40 text-rose-200'
                  : latestEvent.tone === 'boundary'
                    ? 'border-emerald-900/60 bg-emerald-950/30 text-emerald-200'
                    : 'border-slate-800 bg-pitch-850/60 text-slate-300'
              }`}
            >
              {latestEvent.text}
            </div>
          )}

          <BallFeed balls={live.balls} />
        </div>

        {/* Right column: predict / chat / ask */}
        <div className="space-y-4">
          <div className={`${tab === 'predict' ? '' : 'hidden'} lg:block`}>
            <Predictions
              matchId={MATCH_ID}
              user={auth.user}
              currentInnings={live.currentInnings}
              legalBalls={live.legalBalls}
              leaderboardTick={tick}
              onNeedAuth={openAuth}
              onScored={() => setRefreshTick((t) => t + 1)}
            />
          </div>

          <div className={`${tab === 'predict' ? '' : 'hidden'} lg:block`}>
            <Leaderboard matchId={MATCH_ID} leaderboardTick={tick} user={auth.user} />
          </div>

          <div className={`${tab === 'chat' ? '' : 'hidden'} lg:block`}>
            <Chat
              matchId={MATCH_ID}
              user={auth.user}
              messages={live.chat}
              setMessages={live.setChat}
              onNeedAuth={openAuth}
            />
          </div>

          <div className={`${tab === 'ask' ? '' : 'hidden'} lg:block`}>
            <AskMatch matchId={MATCH_ID} />
          </div>
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-pitch-950/95 backdrop-blur lg:hidden"
      >
        <ul className="mx-auto flex max-w-md">
          {TABS.map((t) => (
            <li key={t.id} className="flex-1">
              <button
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`w-full py-3 text-center text-xs font-semibold ${
                  tab === t.id ? 'text-sky-400' : 'text-slate-500'
                }`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        busy={auth.busy}
        error={auth.error}
        login={auth.login}
        signup={auth.signup}
      />
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, wsUrl } from '../api';
import { computeScorecardFromAcc, type InningsAcc } from '../lib/cricket';
import type { BallDto, ChatMessage, InningsScore, Scorecard, WsMessage } from '../types';

export type ConnState = 'connecting' | 'live' | 'reconnecting' | 'loading' | 'error';

export interface LiveEvent {
  id: number;
  text: string;
  tone: 'info' | 'wicket' | 'boundary' | 'summary';
}

export interface InningsSummary {
  innings: number;
  summary: string;
  highlights: string[];
  stats: { runs: number; wickets: number; overs: string };
}

const FEED_LIMIT = 80;
const CHAT_LIMIT = 200;

/**
 * Owns the live match: initial snapshot, WebSocket connection with automatic
 * reconnect + `since`-based replay, incremental scorecard, ball feed, chat
 * and server-pushed events.
 *
 * Reconnection contract: we always remember the last applied `seq` and open the
 * socket with `since=<lastSeq>`, so the hub replays every missed ball in order
 * before resuming live. Duplicates are ignored by seq.
 */
export function useMatchLive(matchId: string) {
  const [conn, setConn] = useState<ConnState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState(1);
  const [acc, setAcc] = useState<Record<number, InningsAcc>>({});
  const [balls, setBalls] = useState<BallDto[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [summary, setSummary] = useState<InningsSummary | null>(null);
  const [leaderboardTick, setLeaderboardTick] = useState(0);
  const [lastReplay, setLastReplay] = useState(0);

  const lastSeqRef = useRef(0);
  const currentInningsRef = useRef(1);
  const matchIdRef = useRef(matchId);
  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const eventIdRef = useRef(0);

  matchIdRef.current = matchId;

  const pushEvent = useCallback((text: string, tone: LiveEvent['tone']) => {
    setEvents((prev) => [{ id: ++eventIdRef.current, text, tone }, ...prev].slice(0, 30));
  }, []);

  /** Apply a single delivery to the accumulator (idempotent per seq is the caller's job). */
  const applyBall = useCallback((b: BallDto) => {
    setAcc((prev) => {
      const cur = prev[b.innings] ?? { runs: 0, wickets: 0, legalBalls: 0 };
      return {
        ...prev,
        [b.innings]: {
          runs: cur.runs + b.runs,
          wickets: cur.wickets + (b.wicket ? 1 : 0),
          legalBalls: cur.legalBalls + (b.legal ? 1 : 0),
        },
      };
    });
    currentInningsRef.current = b.innings;
  }, []);

  // --- initial snapshot -----------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    setConn('loading');
    setError(null);
    setBalls([]);
    setChat([]);
    setEvents([]);

    (async () => {
      try {
        const [{ match, scorecard }, { messages }] = await Promise.all([
          api.match(matchId),
          api.chatHistory(matchId).catch(() => ({ messages: [] as ChatMessage[] })),
        ]);
        if (cancelled) return;

        const seedAcc: Record<number, InningsAcc> = {};
        for (const inn of scorecard.innings) {
          seedAcc[inn.innings] = { runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legalBalls };
        }
        setAcc(seedAcc);
        setCycle(match.cycle);
        setChat(messages.slice(-CHAT_LIMIT));
        lastSeqRef.current = match.seq;
        currentInningsRef.current = scorecard.innings.at(-1)?.innings ?? 1;

        // Recent balls (just for the visible feed) — the scoreboard comes from `acc`.
        const sinceFeed = Math.max(0, match.seq - 60);
        const { balls: recent } = await api.balls(matchId, sinceFeed);
        if (cancelled) return;
        setBalls(recent.filter((b) => b.cycle === match.cycle).slice(-FEED_LIMIT));
        setConn('connecting');
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Failed to load match');
        setConn('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [matchId]);

  // --- websocket with reconnect + replay -----------------------------------
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const sock = new WebSocket(wsUrl(matchId, lastSeqRef.current));
      socketRef.current = sock;

      sock.onopen = () => {
        retryRef.current = 0;
        setConn('live');
      };

      sock.onmessage = (ev) => {
        let msg: WsMessage;
        try {
          msg = JSON.parse(ev.data as string) as WsMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'hello':
            setLastReplay(msg.replayed);
            if (msg.replayed > 0) pushEvent(`Reconnected — caught up ${msg.replayed} ball(s)`, 'info');
            break;
          case 'ball': {
            const b: BallDto = msg;
            if (b.seq <= lastSeqRef.current) return; // dedupe replay vs live
            lastSeqRef.current = b.seq;
            applyBall(b);
            setBalls((prev) => [...prev, b].slice(-FEED_LIMIT));
            if (b.wicket) pushEvent(`WICKET! ${b.batter} ${b.wicketType ?? ''}`.trim(), 'wicket');
            else if (b.runs === 6 || b.runs === 4) pushEvent(`${b.batter} hits ${b.runs}!`, 'boundary');
            break;
          }
          case 'commentary':
            setBalls((prev) => prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.text } : b)));
            break;
          case 'chat':
            setChat((prev) =>
              prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message].slice(-CHAT_LIMIT),
            );
            break;
          case 'leaderboard_updated':
            setLeaderboardTick((t) => t + 1);
            break;
          case 'over_complete':
            pushEvent(`End of over ${msg.over + 1}: ${msg.runs} run(s)`, 'info');
            break;
          case 'innings_end':
            pushEvent(`Innings ${msg.innings} closed on ${msg.runs}/${msg.wickets}`, 'summary');
            break;
          case 'innings_start':
            pushEvent(`Innings ${msg.innings} begins`, 'info');
            break;
          case 'innings_summary':
            setSummary({
              innings: msg.innings,
              summary: msg.summary,
              highlights: msg.highlights,
              stats: msg.stats,
            });
            pushEvent(`Innings summary ready`, 'summary');
            break;
          case 'new_cycle':
            setCycle(msg.cycle);
            setAcc({});
            setBalls([]);
            setSummary(null);
            pushEvent(`New match cycle ${msg.cycle} started`, 'info');
            break;
          default:
            break;
        }
      };

      sock.onclose = () => {
        if (disposed) return;
        setConn('reconnecting');
        const delay = Math.min(8000, 1000 * 2 ** retryRef.current);
        retryRef.current += 1;
        timerRef.current = window.setTimeout(connect, delay);
      };

      sock.onerror = () => sock.close();
    };

    connect();

    const onVisible = () => {
      if (document.visibilityState === 'visible' && socketRef.current?.readyState !== WebSocket.OPEN) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        retryRef.current = 0;
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [matchId, applyBall, pushEvent]);

  const scorecard: Scorecard = computeScorecardFromAcc(acc);
  const liveInnings: InningsScore | undefined = scorecard.innings.at(-1);
  const currentInnings = liveInnings?.innings ?? 1;
  const legalBalls = liveInnings?.legalBalls ?? 0;

  return {
    conn,
    error,
    cycle,
    scorecard,
    liveInnings,
    currentInnings,
    legalBalls,
    balls,
    chat,
    events,
    summary,
    leaderboardTick,
    lastReplay,
    lastSeq: lastSeqRef.current,
    setChat,
  };
}

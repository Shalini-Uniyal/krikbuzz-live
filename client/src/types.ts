/** Wire types shared with the server (see server/src/dto.ts). */

export type Role = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
}

export interface MatchDto {
  id: string;
  name: string;
  teamA: string;
  teamB: string;
  venue: string | null;
  status: string;
  cycle: number;
  seq: number;
}

export interface BallDto {
  seq: number;
  cycle: number;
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
  commentary: string | null;
}

export interface InningsScore {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface Scorecard {
  innings: InningsScore[];
  total: { runs: number; wickets: number; legalBalls: number; overs: string; runRate: number };
}

export interface LeaderboardRow {
  userId: string;
  name: string;
  points: number;
  correct: number;
  predictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface PredictionRecord {
  id: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: number;
  bucketLabel?: string;
  points: number | null;
  scored: boolean;
}

/** Union of every WebSocket message the hub/API emits. */
export type WsMessage =
  | { type: 'hello'; matchId: string; seq: number; replayed: number }
  | ({ type: 'ball'; ts: string } & BallDto)
  | { type: 'commentary'; seq: number; text: string }
  | { type: 'over_complete'; innings: number; over: number; runs: number; bucket: number }
  | { type: 'leaderboard_updated' }
  | { type: 'innings_end'; innings: number; cycle: number; runs: number; wickets: number }
  | { type: 'innings_start'; innings: number; cycle: number }
  | { type: 'new_cycle'; cycle: number }
  | {
      type: 'innings_summary';
      innings: number;
      cycle: number;
      summary: string;
      highlights: string[];
      stats: { runs: number; wickets: number; overs: string };
    }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'pong'; ts: number };

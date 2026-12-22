/** Wire-format DTOs shared by REST and WebSocket so the client sees one shape. */

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt: Date;
}

export function publicUser(u: {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: Date;
}): PublicUser {
  return { id: u.id, email: u.email, name: u.name, role: (u.role as 'fan' | 'admin') ?? 'fan', createdAt: u.createdAt };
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
  createdAt: Date;
}

export function matchDto(m: {
  id: string;
  name: string;
  teamA: string;
  teamB: string;
  venue: string | null;
  status: string;
  cycle: number;
  seq: number;
  createdAt: Date;
}): MatchDto {
  return {
    id: m.id,
    name: m.name,
    teamA: m.teamA,
    teamB: m.teamB,
    venue: m.venue,
    status: m.status,
    cycle: m.cycle,
    seq: m.seq,
    createdAt: m.createdAt,
  };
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
  createdAt?: Date;
}

export function ballDto(b: BallDto): BallDto {
  return {
    seq: b.seq,
    cycle: b.cycle,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    legal: b.legal,
    runs: b.runs,
    extras: b.extras,
    wicket: b.wicket,
    wicketType: b.wicketType,
    batter: b.batter,
    bowler: b.bowler,
    commentary: b.commentary,
    ...(b.createdAt ? { createdAt: b.createdAt } : {}),
  };
}

export interface ChatDto {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: Date;
}

export function chatDto(m: {
  id: string;
  matchId: string;
  userId: string;
  text: string;
  createdAt: Date;
  user?: { name: string } | null;
}): ChatDto {
  return {
    id: m.id,
    matchId: m.matchId,
    userId: m.userId,
    name: m.user?.name ?? 'Fan',
    text: m.text,
    createdAt: m.createdAt,
  };
}

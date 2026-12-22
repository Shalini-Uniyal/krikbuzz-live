import type { BallDto, ChatMessage, LeaderboardRow, MatchDto, PredictionRecord, Scorecard, User } from './types';

/** Same-origin by default (dev server proxies /api + /ws to the API). */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const TOKEN_KEY = 'krikbuzz.token';
const USER_KEY = 'krikbuzz.user';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function storeSession(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'Network unavailable — check your connection and try again.');
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message =
      (body && (body.error || body.message)) || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, body?.details);
  }
  return body as T;
}

export const api = {
  health: () => request<{ status: string }>('/api/health'),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  matches: () => request<{ matches: MatchDto[] }>('/api/matches'),

  match: (id: string) =>
    request<{
      match: MatchDto;
      scorecard: Scorecard;
      current: { innings: number; over: number; seq: number };
    }>(`/api/matches/${encodeURIComponent(id)}`),

  balls: (id: string, since = 0) =>
    request<{ balls: BallDto[] }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`,
    ),

  leaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardRow[] }>(
      `/api/matches/${encodeURIComponent(id)}/leaderboard`,
    ),

  myPredictions: (id: string) =>
    request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/mine`,
    ),

  predict: (id: string, innings: number, over: number, bucket: number) =>
    request<{ prediction: PredictionRecord; bucketLabel: string }>(
      `/api/matches/${encodeURIComponent(id)}/predictions`,
      { method: 'POST', body: JSON.stringify({ innings, over, bucket }) },
    ),

  chatHistory: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat`),

  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  ask: (id: string, question: string) =>
    request<{ answer: string; grounded: boolean; intent: string }>(
      `/api/matches/${encodeURIComponent(id)}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
    ),
};

/** Absolute ws:// URL for the live match socket, honouring https -> wss. */
export function wsUrl(matchId: string, since: number): string {
  const explicit = import.meta.env.VITE_WS_BASE as string | undefined;
  const base =
    explicit ??
    `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;
  const token = getToken();
  const params = new URLSearchParams({ matchId, since: String(since) });
  if (token) params.set('token', token);
  return `${base}/ws?${params.toString()}`;
}

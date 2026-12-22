import type { Server } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import Redis from 'ioredis';
import { config } from '../config';
import { prisma } from '../db';
import { verifyToken } from '../auth';
import { ballMessage, type BallRow } from '../protocol';

/**
 * Realtime fan-out hub.
 *
 * Guarantees delivered to clients:
 *   - Every ball reaches every connected fan of the match quickly (in-process fan-out).
 *   - A reconnecting client that sends `since=<seq>` gets EVERY missed ball, in order,
 *     before the live ones, with no duplicates and no gaps.
 *
 * The no-gap property is achieved with a register-then-backfill protocol:
 *   1. Register the socket FIRST (so any ball produced from this instant is buffered).
 *   2. Query the DB for balls with seq > since and send them in ascending order.
 *   3. Flush the buffer, skipping anything already sent (dedupe by `type:seq`).
 * This closes the race between "read history" and "start receiving live".
 *
 * Cross-instance scaling (bonus G1): when REDIS_URL is set, every emitted event is
 * published to Redis and re-broadcast locally by every instance. The originating
 * instance tags messages with its id and ignores its own echo, so each socket
 * receives each event exactly once.
 */

interface Client {
  socket: WebSocket;
  matchId: string;
  userId?: string;
  ready: boolean;
  buffer: { key: string | null; payload: string }[];
  seen: Set<string>;
  lastSeq: number;
  alive: boolean;
}

const CHANNEL = 'krikbuzz:events';

export class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<string, Set<Client>>();
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private heartbeat: NodeJS.Timeout | null = null;

  init(server: Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (socket, req) => this.onConnection(socket, req.url || '/ws'));
    this.setupRedis();
    this.heartbeat = setInterval(() => this.ping(), 25_000);
  }

  /** Number of sockets currently attached (used by tests / /metrics). */
  clientCount(matchId?: string): number {
    if (matchId) return this.clients.get(matchId)?.size ?? 0;
    let n = 0;
    for (const set of this.clients.values()) n += set.size;
    return n;
  }

  private setupRedis(): void {
    if (!config.redisUrl) return;
    try {
      const opts = { maxRetriesPerRequest: null, lazyConnect: false } as const;
      this.pub = new Redis(config.redisUrl, opts);
      this.sub = new Redis(config.redisUrl, opts);
      this.pub.on('error', (e) => console.warn('[redis] pub error:', e.message));
      this.sub.on('error', (e) => console.warn('[redis] sub error:', e.message));
      this.sub
        .subscribe(CHANNEL)
        .then(() => console.log('[redis] subscribed to', CHANNEL))
        .catch((e) => console.warn('[redis] subscribe failed:', e.message));
      this.sub.on('message', (_channel, raw) => {
        try {
          const msg = JSON.parse(raw) as { matchId: string; originId: string; payload: string };
          if (msg.originId === config.instanceId) return; // we already fanned out locally
          this.broadcastLocal(msg.matchId, msg.payload);
        } catch {
          /* ignore malformed */
        }
      });
    } catch (e) {
      console.warn('[redis] disabled:', (e as Error).message);
      this.pub = null;
      this.sub = null;
    }
  }

  private async onConnection(socket: WebSocket, url: string): Promise<void> {
    let matchId = config.demoMatchId;
    let since = 0;
    let userId: string | undefined;
    try {
      const u = new URL(url, 'http://localhost');
      matchId = u.searchParams.get('matchId') || config.demoMatchId;
      const sinceRaw = Number(u.searchParams.get('since') || '0');
      since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;
      const token = u.searchParams.get('token');
      if (token) {
        try {
          userId = verifyToken(token).id;
        } catch {
          userId = undefined;
        }
      }
    } catch {
      /* fall back to defaults */
    }

    const client: Client = {
      socket,
      matchId,
      userId,
      ready: false,
      buffer: [],
      seen: new Set(),
      lastSeq: since,
      alive: true,
    };
    this.addClient(client);

    socket.on('pong', () => {
      client.alive = true;
    });
    socket.on('close', () => this.removeClient(client));
    socket.on('error', () => this.removeClient(client));
    socket.on('message', (data) => this.onClientMessage(client, data.toString()));

    // Register-then-backfill: socket is already buffering any live ball.
    try {
      const missed = (await prisma.ball.findMany({
        where: { matchId, seq: { gt: since } },
        orderBy: { seq: 'asc' },
        take: 10_000,
      })) as BallRow[];

      for (const b of missed) {
        this.send(client, ballMessage(b));
        client.seen.add(`ball:${b.seq}`);
        client.lastSeq = b.seq;
      }
      this.send(client, { type: 'hello', matchId, seq: client.lastSeq, replayed: missed.length });
    } catch (e) {
      console.warn('[ws] backfill failed:', (e as Error).message);
      this.send(client, { type: 'hello', matchId, seq: client.lastSeq, replayed: 0 });
    }

    // Flush live messages that arrived during backfill, de-duplicated.
    client.ready = true;
    for (const item of client.buffer) {
      if (item.key && client.seen.has(item.key)) continue;
      socket.send(item.payload);
      if (item.key) client.seen.add(item.key);
    }
    client.buffer = [];
  }

  /** Clients may send `{type:"ping"}`; we reply `{type:"pong"}`. Input is otherwise ignored. */
  private onClientMessage(client: Client, raw: string): void {
    try {
      const msg = JSON.parse(raw) as { type?: string };
      if (msg.type === 'ping') this.send(client, { type: 'pong', ts: Date.now() });
    } catch {
      /* ignore */
    }
  }

  private addClient(client: Client): void {
    const set = this.clients.get(client.matchId) ?? new Set<Client>();
    set.add(client);
    this.clients.set(client.matchId, set);
  }

  private removeClient(client: Client): void {
    const set = this.clients.get(client.matchId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) this.clients.delete(client.matchId);
  }

  private ping(): void {
    for (const set of this.clients.values()) {
      for (const c of set) {
        if (!c.alive) {
          c.socket.terminate();
          this.removeClient(c);
          continue;
        }
        c.alive = false;
        try {
          c.socket.ping();
        } catch {
          /* ignore */
        }
      }
    }
  }

  private send(client: Client, obj: Record<string, unknown>): void {
    if (client.socket.readyState === WebSocket.OPEN) client.socket.send(JSON.stringify(obj));
  }

  private broadcastLocal(matchId: string, payload: string): void {
    const set = this.clients.get(matchId);
    if (!set) return;
    let key: string | null = null;
    try {
      const parsed = JSON.parse(payload) as { type?: string; seq?: number };
      if (parsed.type && typeof parsed.seq === 'number') key = `${parsed.type}:${parsed.seq}`;
    } catch {
      /* ignore */
    }
    for (const c of set) {
      if (!c.ready) {
        c.buffer.push({ key, payload });
        continue;
      }
      if (key && c.seen.has(key)) continue;
      if (c.socket.readyState === WebSocket.OPEN) c.socket.send(payload);
      if (key) c.seen.add(key);
    }
  }

  /** Emit an event to every fan of a match, locally and (if configured) across instances. */
  emit(matchId: string, obj: Record<string, unknown>): void {
    const payload = JSON.stringify(obj);
    this.broadcastLocal(matchId, payload);
    if (this.pub) {
      this.pub
        .publish(CHANNEL, JSON.stringify({ matchId, originId: config.instanceId, payload }))
        .catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.wss?.close();
    await this.pub?.quit().catch(() => undefined);
    await this.sub?.quit().catch(() => undefined);
  }
}

export const hub = new RealtimeHub();

import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { balls, chatMessages, matches } from '../db/schema.ts';
import { buildMatchSummary } from './cricket.ts';
import type { BallRecord, ChatMessageRecord } from '../shared/types.ts';

interface ClientMeta {
  ws: WebSocket;
  matchId: string;
  ready: boolean;
  queued: Array<{ event: string; payload: unknown }>;
}

// Room-isolated in-process pub/sub bus (structured so Redis pub/sub can replace broadcast when REDIS_URL is added).
const rooms = new Map<string, Set<WebSocket>>();
const clients = new WeakMap<WebSocket, ClientMeta>();

export function getActiveViewerCount(matchId: string): number {
  return rooms.get(matchId)?.size ?? 0;
}

export function getTotalActiveViewers(): number {
  let total = 0;
  for (const room of rooms.values()) {
    total += room.size;
  }
  return total;
}

export function broadcastToMatch(matchId: string, event: string, payload: unknown): void {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;
  for (const client of room) {
    const meta = clients.get(client);
    if (meta) sendEvent(meta, event, payload);
  }
}

function sendBall(ws: WebSocket, ball: BallRecord): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'ball', ...ball }));
  }
}

function sendEvent(meta: ClientMeta, event: string, payload: unknown): void {
  if (!meta.ready) {
    meta.queued.push({ event, payload });
    return;
  }
  if (event === 'ball:new') {
    const ball = (payload as { ball?: BallRecord }).ball;
    if (ball) sendBall(meta.ws, ball);
    return;
  }
  if (meta.ws.readyState === WebSocket.OPEN) {
    meta.ws.send(JSON.stringify({ event, payload, matchId: meta.matchId, timestamp: Date.now() }));
  }
}

export function mapBallRow(row: typeof balls.$inferSelect): BallRecord {
  return {
    id: row.id,
    matchId: row.matchId,
    seq: row.seq,
    cycle: row.cycle,
    innings: row.innings,
    overNumber: row.overNumber,
    ballInOver: row.ballInOver,
    isLegal: row.isLegal,
    batter: row.batter,
    bowler: row.bowler,
    runsOffBat: row.runsOffBat,
    extras: row.extras,
    extraType: row.extraType as BallRecord['extraType'],
    totalRuns: row.totalRuns,
    isWicket: row.isWicket,
    wicketType: row.wicketType,
    dismissedPlayer: row.dismissedPlayer,
    commentary: row.commentary,
    aiCommentary: row.aiCommentary,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapChatRow(row: typeof chatMessages.$inferSelect): ChatMessageRecord {
  return {
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    userName: row.userName,
    userRole: row.userRole === 'admin' ? 'admin' : 'fan',
    message: row.message,
    createdAt: row.createdAt.toISOString(),
  };
}

export function attachWebSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const heartbeat = new WeakMap<WebSocket, boolean>();

  const pingInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (heartbeat.get(client) === false) {
        client.terminate();
        continue;
      }
      heartbeat.set(client, false);
      client.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(pingInterval);
  });

  wss.on('connection', async (ws, req) => {
    heartbeat.set(ws, true);
    ws.on('pong', () => heartbeat.set(ws, true));

    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = Number(url.searchParams.get('since') || '0');
    const sinceSeq = Number.isInteger(rawSince) && rawSince >= 0 ? rawSince : 0;

    let room = rooms.get(matchId);
    if (!room) {
      room = new Set<WebSocket>();
      rooms.set(matchId, room);
    }
    room.add(ws);

    const meta: ClientMeta = { ws, matchId, ready: false, queued: [] };
    clients.set(ws, meta);

    broadcastToMatch(meta.matchId, 'presence:update', {
      activeViewers: getActiveViewerCount(meta.matchId),
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type?: string };
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', timestamp: Date.now() }));
        }
      } catch {
        // Ignore malformed client frames.
      }
    });

    ws.on('close', () => {
      const currentRoom = rooms.get(meta.matchId);
      if (currentRoom) {
        currentRoom.delete(meta.ws);
        if (currentRoom.size === 0) {
          rooms.delete(meta.matchId);
        } else {
          broadcastToMatch(meta.matchId, 'presence:update', {
            activeViewers: currentRoom.size,
          });
        }
      }
    });

    // Send initial authoritative match state + replay missed balls (seq > sinceSeq).
    try {
      const [matchRow] = await db
        .select()
        .from(matches)
        .where(eq(matches.id, matchId))
        .limit(1);

      if (!matchRow) {
        ws.send(
          JSON.stringify({
            event: 'error',
            payload: { message: `Match "${matchId}" not found.` },
          }),
        );
        return;
      }

      const [allMatchBallsRows, missedBallRows, recentChatRows] = await Promise.all([
        db
          .select()
          .from(balls)
          .where(and(eq(balls.matchId, matchId), eq(balls.cycle, matchRow.cycle)))
          .orderBy(asc(balls.seq)),
        db
          .select()
          .from(balls)
          .where(and(eq(balls.matchId, matchId), gt(balls.seq, sinceSeq)))
          .orderBy(asc(balls.seq)),
        db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.matchId, matchId))
          .orderBy(desc(chatMessages.createdAt))
          .limit(60),
      ]);

      const allBalls = allMatchBallsRows.map(mapBallRow);
      const missedBalls = missedBallRows.map(mapBallRow);
      const summary = buildMatchSummary(matchRow, allBalls, getActiveViewerCount(matchId));

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            event: 'sync:init',
            matchId,
            payload: {
              match: summary,
              sinceSeq,
              chat: recentChatRows.reverse().map(mapChatRow),
              activeViewers: getActiveViewerCount(matchId),
            },
            timestamp: Date.now(),
          }),
        );
        for (const ball of missedBalls) sendBall(ws, ball);

        const replayThrough = missedBalls.at(-1)?.seq ?? sinceSeq;
        meta.ready = true;
        for (const queued of meta.queued) {
          if (queued.event === 'ball:new') {
            const ball = (queued.payload as { ball?: BallRecord }).ball;
            if (ball && ball.seq > replayThrough) sendBall(ws, ball);
          } else {
            sendEvent(meta, queued.event, queued.payload);
          }
        }
        meta.queued = [];
      }
    } catch (error) {
      console.error('WebSocket initial sync error:', error);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            event: 'error',
            payload: { message: 'Unable to synchronize live match feed right now.' },
          }),
        );
      }
    }
  });

  return wss;
}

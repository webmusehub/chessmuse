import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandAck, GameSnapshot, MatchReservationEvent } from '@chessmuse/contracts';
import { loadServerEnv } from './config/env.js';
import { InMemoryGameRepository, type PlayerProfileRecord } from './infrastructure/repository.js';
import type { TokenVerifier } from './modules/auth/token-verifier.js';
import { createServerBundle, type ServerBundle } from './app.js';

class TestTokenVerifier implements TokenVerifier {
  constructor(private readonly repo: InMemoryGameRepository) {}

  async verifyToken(token: string): Promise<PlayerProfileRecord | null> {
    if (!token.startsWith('test-token:')) return null;
    const handle = token.slice('test-token:'.length).trim();
    if (!handle) return null;
    return this.repo.getOrCreateProfileByAuth({
      authUserId: `auth-${handle}`,
      handleHint: handle,
      displayName: handle,
    });
  }
}

function connectClient(baseUrl: string, token: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    socket.once('server:ready', () => resolve(socket));
    socket.once('connect_error', (err) => reject(err));
  });
}

function emitAck<T = CommandAck>(
  socket: ClientSocket,
  event: string,
  payload: unknown,
): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

describe('Gate G3 — Authoritative Multiplayer, Clocks & Concurrency', () => {
  let bundle: ServerBundle;
  let repo: InMemoryGameRepository;
  let baseUrl = '';

  beforeAll(async () => {
    repo = new InMemoryGameRepository();
    const verifier = new TestTokenVerifier(repo);
    const env = loadServerEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      ALLOWED_ORIGINS: 'http://localhost:3000',
      MAX_ACTIVE_GAMES: '30',
      ENABLE_PUBLIC_QUEUES: 'rapid_10_0,blitz_3_2,bullet_1_0',
      ENABLE_RANKED_QUEUE: 'false',
      START_ANCHOR_DELAY_MS: '0',
      RESERVATION_TIMEOUT_MS: '5000',
    });

    bundle = createServerBundle({ env, repo, verifier });
    await new Promise<void>((resolve) => {
      bundle.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = bundle.httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    bundle.matchmaking.shutdown();
    await bundle.coordinator.shutdown();
    bundle.io.close();
    await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));
    await repo.close();
  });

  it('rejects unauthenticated socket connections and ranked queue in G3', async () => {
    await expect(connectClient(baseUrl, '')).rejects.toThrow();
    await expect(connectClient(baseUrl, 'invalid-token')).rejects.toThrow();

    const s1 = await connectClient(baseUrl, 'test-token:alice_ranked');
    const rankedRes = await emitAck(s1, 'queue:join', { presetId: 'rapid_10_0', rated: true });
    expect(rankedRes.ok).toBe(false);
    if (!rankedRes.ok) {
      expect(rankedRes.code).toBe('NOT_AUTHORIZED');
    }
    s1.disconnect();
  });

  it('matches two players, validates moves, enforces idempotency, and handles reconnects', async () => {
    const s1 = await connectClient(baseUrl, 'test-token:player_one');
    const s2 = await connectClient(baseUrl, 'test-token:player_two');

    const res1Promise = new Promise<MatchReservationEvent>((resolve) =>
      s1.once('match:reservation', resolve),
    );
    const res2Promise = new Promise<MatchReservationEvent>((resolve) =>
      s2.once('match:reservation', resolve),
    );
    const match1Promise = new Promise<{ gameId: string; snapshot: GameSnapshot }>((resolve) =>
      s1.once('game:matched', resolve),
    );
    const match2Promise = new Promise<{ gameId: string; snapshot: GameSnapshot }>((resolve) =>
      s2.once('game:matched', resolve),
    );

    expect((await emitAck(s1, 'queue:join', { presetId: 'rapid_10_0', rated: false })).ok).toBe(
      true,
    );
    expect((await emitAck(s2, 'queue:join', { presetId: 'rapid_10_0', rated: false })).ok).toBe(
      true,
    );

    const [r1, r2] = await Promise.all([res1Promise, res2Promise]);
    expect(r1.reservationId).toBe(r2.reservationId);
    expect(r1.yourColor).not.toBe(r2.yourColor);

    await emitAck(s1, 'match:ready', { reservationId: r1.reservationId, ready: true });
    await emitAck(s2, 'match:ready', { reservationId: r2.reservationId, ready: true });

    const [m1, m2] = await Promise.all([match1Promise, match2Promise]);
    expect(m1.gameId).toBe(m2.gameId);

    const whiteSocket = r1.yourColor === 'w' ? s1 : s2;
    const blackSocket = r1.yourColor === 'w' ? s2 : s1;

    // Both clients resume & join game room
    const resumeW = await emitAck(whiteSocket, 'game:resume', { gameId: m1.gameId });
    const resumeB = await emitAck(blackSocket, 'game:resume', { gameId: m1.gameId });
    expect(resumeW.ok).toBe(true);
    expect(resumeB.ok).toBe(true);

    // Out-of-turn move by Black rejected
    const outOfTurn = await emitAck(blackSocket, 'game:move', {
      gameId: m1.gameId,
      commandId: randomUUID(),
      expectedVersion: 0,
      from: 'e7',
      to: 'e5',
    });
    expect(outOfTurn.ok).toBe(false);
    if (!outOfTurn.ok) expect(outOfTurn.code).toBe('NOT_YOUR_TURN');

    // Legal move by White with idempotent retry
    const cmdId = randomUUID();
    const move1 = await emitAck(whiteSocket, 'game:move', {
      gameId: m1.gameId,
      commandId: cmdId,
      expectedVersion: 0,
      from: 'e2',
      to: 'e4',
    });
    expect(move1.ok).toBe(true);
    if (move1.ok) {
      expect(move1.version).toBe(1);
      expect(move1.snapshot?.ply).toBe(1);
    }

    // Duplicate retry returns same version=1 without advancing ply
    const retry1 = await emitAck(whiteSocket, 'game:move', {
      gameId: m1.gameId,
      commandId: cmdId,
      expectedVersion: 0,
      from: 'e2',
      to: 'e4',
    });
    expect(retry1.ok).toBe(true);
    if (retry1.ok) expect(retry1.version).toBe(1);

    // Altered payload with same commandId rejected
    const tamperedRetry = await emitAck(whiteSocket, 'game:move', {
      gameId: m1.gameId,
      commandId: cmdId,
      expectedVersion: 0,
      from: 'd2',
      to: 'd4',
    });
    expect(tamperedRetry.ok).toBe(false);

    // Reconnect test for Black
    const blackHandle = r1.yourColor === 'b' ? 'player_one' : 'player_two';
    blackSocket.disconnect();
    const blackReconnected = await connectClient(baseUrl, `test-token:${blackHandle}`);
    const resumed = await emitAck(blackReconnected, 'game:resume', { gameId: m1.gameId });
    expect(resumed.ok).toBe(true);
    if (resumed.ok) {
      expect(resumed.snapshot?.ply).toBe(1);
    }

    // Resign finishes match
    const resignAck = await emitAck(blackReconnected, 'game:resign', {
      gameId: m1.gameId,
      commandId: randomUUID(),
      expectedVersion: 1,
    });
    expect(resignAck.ok).toBe(true);
    if (resignAck.ok) {
      expect(resignAck.snapshot?.status).toBe('completed');
      expect(resignAck.snapshot?.result).toBe('1-0');
    }

    whiteSocket.disconnect();
    blackReconnected.disconnect();
  });

  it('handles 20 concurrent games (40 simulated players) with p95 move ack < 500ms', async () => {
    const numGames = 20;
    const sockets: ClientSocket[] = [];
    const latenciesMs: number[] = [];

    for (let i = 0; i < numGames * 2; i += 1) {
      sockets.push(await connectClient(baseUrl, `test-token:load_p_${i}`));
    }

    const games: Array<{ gameId: string; white: ClientSocket; black: ClientSocket }> = [];

    for (let g = 0; g < numGames; g += 1) {
      const sA = sockets[g * 2]!;
      const sB = sockets[g * 2 + 1]!;
      const rAPromise = new Promise<MatchReservationEvent>((r) => sA.once('match:reservation', r));
      const rBPromise = new Promise<MatchReservationEvent>((r) => sB.once('match:reservation', r));
      const mAPromise = new Promise<{ gameId: string }>((r) => sA.once('game:matched', r));

      await emitAck(sA, 'queue:join', { presetId: 'rapid_10_0', rated: false });
      await emitAck(sB, 'queue:join', { presetId: 'rapid_10_0', rated: false });
      const [rA, rB] = await Promise.all([rAPromise, rBPromise]);
      await Promise.all([
        emitAck(sA, 'match:ready', { reservationId: rA.reservationId, ready: true }),
        emitAck(sB, 'match:ready', { reservationId: rB.reservationId, ready: true }),
      ]);
      const matched = await mAPromise;
      games.push({
        gameId: matched.gameId,
        white: rA.yourColor === 'w' ? sA : sB,
        black: rA.yourColor === 'w' ? sB : sA,
      });
    }

    expect(games).toHaveLength(20);

    // Submit concurrent moves across all 20 games and measure ack latency
    await Promise.all(
      games.map(async (g) => {
        const t0 = performance.now();
        const ack1 = await emitAck(g.white, 'game:move', {
          gameId: g.gameId,
          commandId: randomUUID(),
          expectedVersion: 0,
          from: 'e2',
          to: 'e4',
        });
        latenciesMs.push(performance.now() - t0);
        expect(ack1.ok).toBe(true);

        const t1 = performance.now();
        const ack2 = await emitAck(g.black, 'game:move', {
          gameId: g.gameId,
          commandId: randomUUID(),
          expectedVersion: 1,
          from: 'e7',
          to: 'e5',
        });
        latenciesMs.push(performance.now() - t1);
        expect(ack2.ok).toBe(true);
      }),
    );

    latenciesMs.sort((a, b) => a - b);
    const p95 = latenciesMs[Math.floor(latenciesMs.length * 0.95)] ?? 0;
    const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    console.log(
      `[LOAD_TEST] 20 concurrent games (40 players): 40 moves, p95=${p95.toFixed(2)}ms, RSS=${rssMb}MB`,
    );
    expect(p95).toBeLessThan(500);

    for (const s of sockets) s.disconnect();
  });
});

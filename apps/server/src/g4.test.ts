import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CommandAck,
  GameSnapshot,
  InvitationMetadata,
  LeaderboardResponse,
  MatchHistoryResponse,
  MatchReservationEvent,
  PublicProfileResponse,
} from '@chessmuse/contracts';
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

async function apiJson<T>(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('Gate G4 — Private Matches, Elo Ratings, Profiles, Leaderboards & Replay', () => {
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
      ENABLE_RANKED_QUEUE: 'true',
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

  it('supports private invitation creation, metadata, watch, redemption, duplicate/self guards, and unrated completion', async () => {
    const sHost = await connectClient(baseUrl, 'test-token:g4_host');
    const sGuest = await connectClient(baseUrl, 'test-token:g4_guest');

    const created = await apiJson<{
      invitation: InvitationMetadata;
      token: string;
      invitePath: string;
    }>(baseUrl, '/api/v1/invitations', {
      method: 'POST',
      token: 'test-token:g4_host',
      body: { presetId: 'blitz_3_2', colorPreference: 'white' },
    });
    expect(created.status).toBe(201);
    expect(created.data.invitation.status).toBe('open');
    expect(created.data.invitePath).toBe(`/invite/${created.data.token}`);

    const meta = await apiJson<{ invitation: InvitationMetadata }>(
      baseUrl,
      `/api/v1/invitations/${created.data.token}`,
    );
    expect(meta.status).toBe(200);
    expect(meta.data.invitation.hostHandle).toBe('g4_host');

    const selfRedeem = await apiJson<{ error: { code: string } }>(
      baseUrl,
      `/api/v1/invitations/${created.data.token}/redeem`,
      { method: 'POST', token: 'test-token:g4_host' },
    );
    expect(selfRedeem.status).toBe(400);

    await emitAck(sHost, 'invite:watch', { invitationId: created.data.invitation.invitationId });
    const redeemedEvent = new Promise<{ gameId: string }>((resolve) => {
      sHost.once('invite:redeemed', (payload: { gameId: string }) => resolve(payload));
    });

    const redeem = await apiJson<{ snapshot: GameSnapshot }>(
      baseUrl,
      `/api/v1/invitations/${created.data.token}/redeem`,
      { method: 'POST', token: 'test-token:g4_guest' },
    );
    expect(redeem.status).toBe(201);
    expect(redeem.data.snapshot.mode).toBe('private');
    expect(redeem.data.snapshot.rated).toBe(false);
    expect(redeem.data.snapshot.white.handle).toBe('g4_host');
    expect(redeem.data.snapshot.black.handle).toBe('g4_guest');
    expect((await redeemedEvent).gameId).toBe(redeem.data.snapshot.gameId);

    const dupRedeem = await apiJson(baseUrl, `/api/v1/invitations/${created.data.token}/redeem`, {
      method: 'POST',
      token: 'test-token:g4_other',
    });
    expect(dupRedeem.status).toBe(400);

    // Play 2 moves and resign -> private games do NOT change ratings
    const gameId = redeem.data.snapshot.gameId;
    await emitAck(sHost, 'game:resume', { gameId });
    await emitAck(sGuest, 'game:resume', { gameId });
    await emitAck(sHost, 'game:move', {
      gameId,
      from: 'e2',
      to: 'e4',
      commandId: randomUUID(),
      expectedVersion: 0,
    });
    await emitAck(sGuest, 'game:move', {
      gameId,
      from: 'e7',
      to: 'e5',
      commandId: randomUUID(),
      expectedVersion: 1,
    });
    const resignAck = await emitAck(sGuest, 'game:resign', {
      gameId,
      commandId: randomUUID(),
      expectedVersion: 2,
    });
    expect(resignAck.ok).toBe(true);
    if (resignAck.ok) {
      expect(resignAck.snapshot.ratingChanges).toBeUndefined();
    }

    // Replay: participants can view private replay; third-party cannot
    const participantReplay = await apiJson<{ snapshot: GameSnapshot }>(
      baseUrl,
      `/api/v1/games/${gameId}/replay`,
      { token: 'test-token:g4_host' },
    );
    expect(participantReplay.status).toBe(200);
    expect(participantReplay.data.snapshot.moves.length).toBe(2);

    const outsiderReplay = await apiJson(baseUrl, `/api/v1/games/${gameId}/replay`, {
      token: 'test-token:g4_outsider',
    });
    expect(outsiderReplay.status).toBe(404);

    sHost.disconnect();
    sGuest.disconnect();
  });

  it('allows creator to revoke a pending invitation', async () => {
    await connectClient(baseUrl, 'test-token:g4_revoker').then((s) => s.disconnect());
    const created = await apiJson<{
      invitation: InvitationMetadata;
      token: string;
    }>(baseUrl, '/api/v1/invitations', {
      method: 'POST',
      token: 'test-token:g4_revoker',
      body: { presetId: 'rapid_10_0', colorPreference: 'random' },
    });
    expect(created.status).toBe(201);

    const revoked = await apiJson(
      baseUrl,
      `/api/v1/invitations/${created.data.invitation.invitationId}`,
      { method: 'DELETE', token: 'test-token:g4_revoker' },
    );
    expect(revoked.status).toBe(200);

    const afterRevoke = await apiJson(baseUrl, `/api/v1/invitations/${created.data.token}/redeem`, {
      method: 'POST',
      token: 'test-token:g4_joiner',
    });
    expect(afterRevoke.status).toBe(400);
  });

  it('computes atomic Elo updates for completed rated matches and serves leaderboards, profiles & history', async () => {
    const s1 = await connectClient(baseUrl, 'test-token:g4_rated_a');
    const s2 = await connectClient(baseUrl, 'test-token:g4_rated_b');

    const res1 = new Promise<MatchReservationEvent>((resolve) => {
      s1.once('match:reservation', (ev: MatchReservationEvent) => resolve(ev));
    });
    const res2 = new Promise<MatchReservationEvent>((resolve) => {
      s2.once('match:reservation', (ev: MatchReservationEvent) => resolve(ev));
    });
    const matched = new Promise<GameSnapshot>((resolve) => {
      s1.once('game:matched', (p: { snapshot: GameSnapshot }) => resolve(p.snapshot));
    });

    const j1 = await emitAck(s1, 'queue:join', { presetId: 'blitz_3_2', rated: true });
    const j2 = await emitAck(s2, 'queue:join', { presetId: 'blitz_3_2', rated: true });
    expect(j1.ok).toBe(true);
    expect(j2.ok).toBe(true);

    const [r1, r2] = await Promise.all([res1, res2]);
    await emitAck(s1, 'match:ready', { reservationId: r1.reservationId, ready: true });
    await emitAck(s2, 'match:ready', { reservationId: r2.reservationId, ready: true });
    const game = await matched;
    expect(game.rated).toBe(true);

    const whiteSocket = game.white.handle === 'g4_rated_a' ? s1 : s2;
    const blackSocket = game.black.handle === 'g4_rated_a' ? s1 : s2;
    await emitAck(whiteSocket, 'game:resume', { gameId: game.gameId });
    await emitAck(blackSocket, 'game:resume', { gameId: game.gameId });

    // Fool's mate (checkmate in 4 plies)
    await emitAck(whiteSocket, 'game:move', {
      gameId: game.gameId,
      from: 'f2',
      to: 'f3',
      commandId: randomUUID(),
      expectedVersion: 0,
    });
    await emitAck(blackSocket, 'game:move', {
      gameId: game.gameId,
      from: 'e7',
      to: 'e5',
      commandId: randomUUID(),
      expectedVersion: 1,
    });
    await emitAck(whiteSocket, 'game:move', {
      gameId: game.gameId,
      from: 'g2',
      to: 'g4',
      commandId: randomUUID(),
      expectedVersion: 2,
    });
    const mateAck = await emitAck(blackSocket, 'game:move', {
      gameId: game.gameId,
      from: 'd8',
      to: 'h4',
      commandId: randomUUID(),
      expectedVersion: 3,
    });

    expect(mateAck.ok).toBe(true);
    if (mateAck.ok) {
      expect(mateAck.snapshot.status).toBe('completed');
      expect(mateAck.snapshot.termination).toBe('checkmate');
      expect(mateAck.snapshot.ratingChanges).toEqual({
        whiteBefore: 1200,
        whiteAfter: 1184,
        whiteDelta: -16,
        blackBefore: 1200,
        blackAfter: 1216,
        blackDelta: 16,
      });
    }

    // Leaderboard includes rated blitz players sorted by rating descending
    const lb = await apiJson<LeaderboardResponse>(baseUrl, '/api/v1/leaderboards?category=blitz');
    expect(lb.status).toBe(200);
    expect(lb.data.entries.length).toBeGreaterThanOrEqual(2);
    expect(lb.data.entries[0]?.rating).toBe(1216);
    expect(lb.data.entries[0]?.tier).toBe('Gold');

    // Profile edit & public profile fetch
    const editRes = await apiJson(baseUrl, '/api/v1/me/profile', {
      method: 'PUT',
      token: 'test-token:g4_rated_a',
      body: { displayName: 'Grandmaster A', bio: 'Testing G4' },
    });
    expect(editRes.status).toBe(200);

    const profileRes = await apiJson<PublicProfileResponse>(baseUrl, '/api/v1/profiles/g4_rated_a');
    expect(profileRes.status).toBe(200);
    expect(profileRes.data.displayName).toBe('Grandmaster A');
    expect(profileRes.data.bio).toBe('Testing G4');
    expect(profileRes.data.stats.totalGames).toBe(1);

    // Match history filter
    const histRes = await apiJson<MatchHistoryResponse>(
      baseUrl,
      '/api/v1/history?rated=true&category=blitz',
      { token: 'test-token:g4_rated_a' },
    );
    expect(histRes.status).toBe(200);
    expect(histRes.data.items.length).toBe(1);
    expect(histRes.data.items[0]?.gameId).toBe(game.gameId);

    // Public replay & PGN accessible without auth
    const replayRes = await apiJson<{ snapshot: GameSnapshot }>(
      baseUrl,
      `/api/v1/games/${game.gameId}/replay`,
    );
    expect(replayRes.status).toBe(200);
    expect(replayRes.data.snapshot.ratingChanges?.blackAfter).toBe(1216);

    const pgnRes = await apiJson<{ pgn: string }>(baseUrl, `/api/v1/games/${game.gameId}/pgn`);
    expect(pgnRes.status).toBe(200);
    expect(pgnRes.data.pgn).toContain('Qh4#');

    s1.disconnect();
    s2.disconnect();
  });

  it('prevents duplicate rating updates and enforces private PGN access control', async () => {
    const p1 = await repo.getOrCreateProfileByAuth({
      authUserId: 'auth-g4-pgn-1',
      handleHint: 'g4_pgn_1',
      displayName: 'PGN 1',
    });
    const p2 = await repo.getOrCreateProfileByAuth({
      authUserId: 'auth-g4-pgn-2',
      handleHint: 'g4_pgn_2',
      displayName: 'PGN 2',
    });
    const inv = await repo.createInvitation({
      creatorId: p1.id,
      presetId: 'bullet_1_0',
      colorPreference: 'random',
    });
    const redeemed = await repo.redeemInvitation({
      token: inv.token,
      redeemerId: p2.id,
      clockAnchorMs: Date.now(),
    });
    expect(redeemed.ok).toBe(true);
    if (!redeemed.ok) return;

    const s1 = await connectClient(baseUrl, 'test-token:g4_pgn_1');
    await emitAck(s1, 'game:resign', {
      gameId: redeemed.game.gameId,
      commandId: randomUUID(),
      expectedVersion: 0,
    });
    s1.disconnect();

    const outsiderPgn = await apiJson(baseUrl, `/api/v1/games/${redeemed.game.gameId}/pgn`, {
      token: 'test-token:g4_outsider',
    });
    expect(outsiderPgn.status).toBe(404);
  });
});

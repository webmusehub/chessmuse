import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AdminAuditItem,
  AdminOverviewResponse,
  AdminReportItem,
  CommandAck,
  FairPlayFlagItem,
} from '@chessmuse/contracts';
import { loadServerEnv } from './config/env.js';
import { InMemoryGameRepository, type PlayerProfileRecord } from './infrastructure/repository.js';
import type { TokenVerifier } from './modules/auth/token-verifier.js';
import { createServerBundle, type ServerBundle } from './app.js';

class G5TestVerifier implements TokenVerifier {
  private readonly bannedIds = new Set<string>();

  constructor(private readonly repo: InMemoryGameRepository) {}

  invalidatePlayer(playerId: string): void {
    this.bannedIds.add(playerId);
  }

  async verifyToken(token: string): Promise<PlayerProfileRecord | null> {
    if (!token.startsWith('g5-token:')) return null;
    const handle = token.slice('g5-token:'.length).trim();
    if (!handle) return null;
    const prof = await this.repo.getOrCreateProfileByAuth({
      authUserId: `g5-auth-${handle}`,
      handleHint: handle,
      displayName: handle,
    });
    if (this.bannedIds.has(prof.id)) return null;
    return prof;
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

describe('Gate G5 — RBAC, Moderation, Reporting, Fair-Play & Security', () => {
  let bundle: ServerBundle;
  let repo: InMemoryGameRepository;
  let baseUrl = '';

  beforeAll(async () => {
    repo = new InMemoryGameRepository();
    const verifier = new G5TestVerifier(repo);
    const env = loadServerEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      ALLOWED_ORIGINS: 'http://localhost:3000',
      MAX_ACTIVE_GAMES: '20',
      ENABLE_PUBLIC_QUEUES: 'rapid_10_0',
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

    const adminProf = await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_admin',
      handleHint: 'g5_admin',
      displayName: 'Founder Admin',
    });
    const modProf = await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_mod',
      handleHint: 'g5_mod',
      displayName: 'Moderator',
    });
    await bundle.adminRepo.grantStaffRole(adminProf.id, 'admin', adminProf.id);
    await bundle.adminRepo.grantStaffRole(modProf.id, 'moderator', adminProf.id);
  });

  afterAll(async () => {
    bundle.matchmaking.shutdown();
    await bundle.coordinator.shutdown();
    bundle.io.close();
    await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));
    await repo.close();
  });

  it('enforces RBAC so ordinary players and moderators cannot escalate or access admin-only endpoints', async () => {
    await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_player',
      handleHint: 'g5_player',
      displayName: 'Player',
    });

    const playerAdmin = await apiJson(baseUrl, '/api/v1/admin/overview', {
      token: 'g5-token:g5_player',
    });
    expect(playerAdmin.status).toBe(403);

    const modOverview = await apiJson<AdminOverviewResponse>(baseUrl, '/api/v1/admin/overview', {
      token: 'g5-token:g5_mod',
    });
    expect(modOverview.status).toBe(200);

    const modSettings = await apiJson(baseUrl, '/api/v1/admin/settings', {
      token: 'g5-token:g5_mod',
    });
    expect(modSettings.status).toBe(403);

    const adminSettings = await apiJson(baseUrl, '/api/v1/admin/settings', {
      token: 'g5-token:g5_admin',
    });
    expect(adminSettings.status).toBe(200);
  });

  it('supports player reporting, duplicate protection, resolution, sanctions, and immediate socket disconnect', async () => {
    const targetSocket = await connectClient(baseUrl, 'g5-token:g5_target');
    const targetProf = await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_target',
      handleHint: 'g5_target',
      displayName: 'Target',
    });

    // Self-report rejected
    const selfReport = await apiJson(baseUrl, '/api/v1/reports', {
      method: 'POST',
      token: 'g5-token:g5_target',
      body: {
        targetHandle: 'g5_target',
        category: 'suspected_cheating',
        description: 'Testing self report rejection',
      },
    });
    expect(selfReport.status).toBe(400);

    // Valid report from player
    const validReport = await apiJson<{ reportId: string }>(baseUrl, '/api/v1/reports', {
      method: 'POST',
      token: 'g5-token:g5_player',
      body: {
        targetHandle: 'g5_target',
        category: 'harassment',
        description: 'Abusive behaviour in match',
      },
    });
    expect(validReport.status).toBe(201);

    // Duplicate report within 24h rejected
    const dupReport = await apiJson(baseUrl, '/api/v1/reports', {
      method: 'POST',
      token: 'g5-token:g5_player',
      body: {
        targetHandle: 'g5_target',
        category: 'harassment',
        description: 'Duplicate report attempt',
      },
    });
    expect(dupReport.status).toBe(400);

    const reportsList = await apiJson<{ reports: AdminReportItem[] }>(
      baseUrl,
      '/api/v1/admin/reports?status=open',
      { token: 'g5-token:g5_mod' },
    );
    expect(reportsList.data.reports.some((r) => r.id === validReport.data.reportId)).toBe(true);

    // Resolve report with online_suspension -> active socket disconnects immediately
    const disconnected = new Promise<void>((resolve) => {
      targetSocket.once('disconnect', () => resolve());
    });
    const resolveRes = await apiJson(
      baseUrl,
      `/api/v1/admin/reports/${validReport.data.reportId}/resolve`,
      {
        method: 'POST',
        token: 'g5-token:g5_mod',
        body: {
          status: 'resolved',
          moderatorNotes: 'Confirmed harassment',
          reason: 'Suspended 24h for harassment',
          sanction: { kind: 'online_suspension' },
        },
      },
    );
    expect(resolveRes.status).toBe(200);
    await disconnected;

    // Reconnecting with suspended token is rejected
    await expect(connectClient(baseUrl, 'g5-token:g5_target')).rejects.toBeDefined();

    // Audit log recorded the resolution & sanction
    const auditRes = await apiJson<{ logs: AdminAuditItem[] }>(baseUrl, '/api/v1/admin/audit', {
      token: 'g5-token:g5_admin',
    });
    expect(auditRes.status).toBe(200);
    expect(auditRes.data.logs.some((l) => l.targetHandle === 'g5_target')).toBe(true);
    expect(targetProf.id).toBeTruthy();
  });

  it('records fair-play indicators for invalid move bursts and enforces maintenance mode', async () => {
    const s1 = await connectClient(baseUrl, 'g5-token:g5_fp1');
    const s2 = await connectClient(baseUrl, 'g5-token:g5_fp2');
    const p1 = await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_fp1',
      handleHint: 'g5_fp1',
      displayName: 'FP1',
    });
    const p2 = await repo.getOrCreateProfileByAuth({
      authUserId: 'g5-auth-g5_fp2',
      handleHint: 'g5_fp2',
      displayName: 'FP2',
    });

    const game = await repo.createGameWithSeats({
      whiteId: p1.id,
      blackId: p2.id,
      mode: 'public',
      category: 'rapid',
      rated: false,
      baseMs: 600_000,
      incrementMs: 0,
      clockAnchorMs: Date.now(),
    });
    bundle.coordinator.registerExternalGame(game);

    // Trigger 6 illegal move attempts in rapid succession
    for (let i = 0; i < 6; i += 1) {
      await emitAck(s1, 'game:move', {
        gameId: game.gameId,
        commandId: randomUUID(),
        expectedVersion: 0,
        from: 'e2',
        to: 'e5',
      });
    }

    const flagsRes = await apiJson<{ flags: FairPlayFlagItem[] }>(
      baseUrl,
      '/api/v1/admin/fair-play',
      { token: 'g5-token:g5_mod' },
    );
    expect(flagsRes.status).toBe(200);
    expect(flagsRes.data.flags.some((f) => f.indicator === 'invalid_move_burst')).toBe(true);

    // Enable maintenance mode via admin -> queue:join is blocked
    const maintRes = await apiJson(baseUrl, '/api/v1/admin/settings', {
      method: 'PUT',
      token: 'g5-token:g5_admin',
      body: { maintenanceMode: true, reason: 'Scheduled maintenance test' },
    });
    expect(maintRes.status).toBe(200);

    const joinAck = await emitAck(s2, 'queue:join', { presetId: 'rapid_10_0', rated: false });
    expect(joinAck.ok).toBe(false);
    if (!joinAck.ok) {
      expect(joinAck.code).toBe('TEMPORARILY_UNAVAILABLE');
    }

    s1.disconnect();
    s2.disconnect();
  });
});

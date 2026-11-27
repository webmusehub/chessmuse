import { createServer, type Server as HttpServer } from 'node:http';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import {
  CreateInvitationSchema,
  CreateReportSchema,
  CreateSanctionSchema,
  ProfileUpdateSchema,
  RatingCategorySchema,
  ResolveReportSchema,
  ReviewFairPlayFlagSchema,
  RevokeSanctionSchema,
  SystemSettingsUpdateSchema,
  type ApiErrorEnvelope,
  type QueueConfigResponse,
  type StaffRole,
} from '@chessmuse/contracts';
import { buildPgn } from '@chessmuse/chess-domain';
import type { ServerEnv } from './config/env.js';
import {
  InMemoryGameRepository,
  PostgresGameRepository,
  type GameRepository,
} from './infrastructure/repository.js';
import {
  InMemoryAdminRepository,
  PostgresAdminRepository,
  type AdminRepository,
} from './infrastructure/admin-repository.js';
import type { TokenVerifier } from './modules/auth/token-verifier.js';
import { FairPlayService } from './modules/fair-play/fair-play-service.js';
import { GameCoordinator, type MonotonicClock } from './modules/games/game-coordinator.js';
import { MatchmakingService } from './modules/matchmaking/matchmaking-service.js';
import { attachSocketGateway } from './realtime/socket-gateway.js';

export interface ServerBundle {
  readonly app: Express;
  readonly httpServer: HttpServer;
  readonly io: SocketIOServer;
  readonly coordinator: GameCoordinator;
  readonly matchmaking: MatchmakingService;
  readonly adminRepo: AdminRepository;
}

function sendError(
  res: Response,
  status: number,
  code: ApiErrorEnvelope['error']['code'],
  message: string,
): void {
  const body: ApiErrorEnvelope = {
    error: { code, message },
  };
  res.status(status).json(body);
}

/**
 * Builds the complete Express + Socket.IO + Matchmaking + GameCoordinator bundle.
 */
export function createServerBundle(params: {
  env: ServerEnv;
  repo: GameRepository;
  verifier: TokenVerifier;
  clock?: MonotonicClock;
  adminRepo?: AdminRepository;
}): ServerBundle {
  const { env, repo, verifier, clock } = params;
  const adminRepo: AdminRepository =
    params.adminRepo ??
    (repo instanceof PostgresGameRepository
      ? new PostgresAdminRepository(repo.getPool())
      : new InMemoryAdminRepository(repo as InMemoryGameRepository, {
          enabledPresets: env.ENABLE_PUBLIC_QUEUES,
          rankedEnabled: env.ENABLE_RANKED_QUEUE,
          maxActiveGames: env.MAX_ACTIVE_GAMES,
        }));
  const fairPlay = new FairPlayService(adminRepo);
  const app = express();
  const httpServer = createServer(app);
  const startedAtMs = Date.now();

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
    maxHttpBufferSize: 32 * 1024,
  });

  const coordinator = new GameCoordinator({
    repo,
    clock,
    startAnchorDelayMs: env.START_ANCHOR_DELAY_MS,
    onSnapshot: (gameId, snapshot) => {
      io.to(`game:${gameId}`).emit('game:snapshot', snapshot);
    },
  });

  const matchmaking = new MatchmakingService({
    repo,
    coordinator,
    enabledPresets: env.ENABLE_PUBLIC_QUEUES,
    rankedEnabled: env.ENABLE_RANKED_QUEUE,
    maxActiveGames: env.MAX_ACTIVE_GAMES,
    reservationTimeoutMs: env.RESERVATION_TIMEOUT_MS,
    callbacks: {
      onQueueStatus: (playerId, event) => {
        io.to(`user:${playerId}`).emit('queue:status', event);
      },
      onReservation: (playerId, event) => {
        io.to(`user:${playerId}`).emit('match:reservation', event);
      },
      onMatched: ([whiteId, blackId], snapshot) => {
        io.to(`user:${whiteId}`)
          .to(`user:${blackId}`)
          .emit('game:matched', { gameId: snapshot.gameId, snapshot });
      },
    },
  });

  attachSocketGateway({
    io,
    verifier,
    coordinator,
    matchmaking,
    fairPlay,
    isMaintenanceMode: async () => {
      try {
        const s = await adminRepo.getSystemSettings();
        return s.maintenanceMode;
      } catch {
        return false;
      }
    },
  });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.ALLOWED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('ORIGIN_NOT_ALLOWED'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '32kb' }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      max: 120,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: {
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many API requests, please try again shortly.',
        },
      },
    }),
  );

  app.get('/health', async (_req: Request, res: Response) => {
    const activeGames = await repo.countActiveGames();
    const mem = process.memoryUsage();
    let maintenanceMode = false;
    try {
      const s = await adminRepo.getSystemSettings();
      maintenanceMode = s.maintenanceMode;
    } catch {
      // Ignore in minimal createApp compatibility test
    }
    res.status(200).json({
      status: 'ok',
      service: '@chessmuse/server',
      uptimeMs: Date.now() - startedAtMs,
      activeGames,
      persistenceMode: repo.mode,
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      maintenanceMode,
    });
  });

  app.get('/api/v1/queue/config', async (_req: Request, res: Response) => {
    const activeGamesCount = await repo.countActiveGames();
    const settings = await adminRepo.getSystemSettings().catch(() => null);
    const payload: QueueConfigResponse = {
      enabledPresets: settings?.enabledPresets ?? env.ENABLE_PUBLIC_QUEUES,
      rankedEnabled: settings?.rankedEnabled ?? env.ENABLE_RANKED_QUEUE,
      maxActiveGames: settings?.maxActiveGames ?? env.MAX_ACTIVE_GAMES,
      activeGamesCount,
      maintenanceMode: settings?.maintenanceMode ?? false,
      registrationEnabled: settings?.registrationEnabled ?? true,
    };
    res.status(200).json(payload);
  });

  const requireAuth = async (req: Request, res: Response) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      sendError(res, 401, 'NOT_AUTHORIZED', 'Authentication required.');
      return null;
    }
    const player = await verifier.verifyToken(token);
    if (!player) {
      sendError(res, 401, 'NOT_AUTHORIZED', 'Invalid or expired session token.');
      return null;
    }
    return player;
  };

  const optionalAuth = async (req: Request) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return null;
    return verifier.verifyToken(token);
  };

  app.get('/api/v1/me', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const [seat, staffRole] = await Promise.all([
      repo.getActiveSeatForPlayer(player.id),
      adminRepo.getStaffRole(player.id),
    ]);
    res.status(200).json({
      player: {
        id: player.id,
        handle: player.handle,
        displayName: player.displayName,
        staffRole,
      },
      activeGameId: seat?.gameId ?? null,
    });
  });

  app.get('/api/v1/games/:id', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const gameId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(gameId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid game identifier.');
      return;
    }
    const snapshot = await coordinator.getAuthorizedSnapshot(player.id, gameId);
    if (!snapshot) {
      sendError(res, 403, 'NOT_AUTHORIZED', 'Game not found or access denied.');
      return;
    }
    res.status(200).json({ snapshot });
  });

  app.get('/api/v1/games/:id/replay', async (req: Request, res: Response) => {
    const viewer = await optionalAuth(req);
    const gameId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(gameId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid game identifier.');
      return;
    }
    const snapshot = await repo.getGameReplay(gameId, viewer?.id);
    if (!snapshot) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Replay not found or access denied.');
      return;
    }
    res.status(200).json({ snapshot });
  });

  app.get('/api/v1/games/:id/pgn', async (req: Request, res: Response) => {
    const viewer = await optionalAuth(req);
    const gameId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(gameId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid game identifier.');
      return;
    }
    const snapshot = await repo.getGameReplay(gameId, viewer?.id);
    if (!snapshot) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Game not found or access denied.');
      return;
    }
    const pgn = buildPgn(
      snapshot.moves.map((m) => m.uci),
      {
        event: `ChessMuse ${snapshot.mode === 'private' ? 'Private' : snapshot.rated ? 'Rated' : 'Casual'} ${snapshot.category}`,
        white: snapshot.white.handle,
        black: snapshot.black.handle,
        result: snapshot.result ?? '*',
      },
      snapshot.initialFen,
    );
    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'application/x-chess-pgn; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="chessmuse-${snapshot.gameId}.pgn"`,
      );
      res.status(200).send(pgn);
      return;
    }
    res.status(200).json({ pgn });
  });

  app.post('/api/v1/invitations', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const parsed = CreateInvitationSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid invitation options.');
      return;
    }
    const activeSeat = await repo.getActiveSeatForPlayer(player.id);
    if (activeSeat) {
      sendError(res, 409, 'VALIDATION_ERROR', 'Finish your active match before creating a room.');
      return;
    }
    const created = await repo.createInvitation({
      creatorId: player.id,
      presetId: parsed.data.presetId,
      colorPreference: parsed.data.colorPreference,
    });
    res.status(201).json({
      invitation: created.metadata,
      token: created.token,
      invitePath: `/invite/${created.token}`,
    });
  });

  app.get('/api/v1/invitations/:token', async (req: Request, res: Response) => {
    const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!token || token.length < 4 || token.length > 64) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid invitation code.');
      return;
    }
    const invitation = await repo.getInvitationByToken(token);
    if (!invitation) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Invitation not found.');
      return;
    }
    res.status(200).json({ invitation });
  });

  app.delete('/api/v1/invitations/:id', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const invitationId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(invitationId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid invitation identifier.');
      return;
    }
    const revoked = await repo.revokeInvitation(invitationId, player.id);
    if (!revoked) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Invitation not found or already closed.');
      return;
    }
    io.to(`invite:${invitationId}`).emit('invite:revoked', { invitationId });
    res.status(200).json({ ok: true });
  });

  app.post('/api/v1/invitations/:token/redeem', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!token || token.length < 4 || token.length > 64) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid invitation code.');
      return;
    }
    const activeCount = await repo.countActiveGames();
    if (activeCount >= env.MAX_ACTIVE_GAMES) {
      sendError(
        res,
        429,
        'RATE_LIMITED',
        'Server match capacity reached. Please try again shortly.',
      );
      return;
    }
    const result = await repo.redeemInvitation({
      token,
      redeemerId: player.id,
      clockAnchorMs: Date.now() + env.START_ANCHOR_DELAY_MS,
    });
    if (!result.ok) {
      const status = result.code === 'NOT_AUTHORIZED' ? 403 : 400;
      sendError(res, status, result.code, result.message);
      return;
    }
    const snapshot = coordinator.registerExternalGame(result.game);
    io.to(`invite:${result.invitationId}`).emit('invite:redeemed', {
      invitationId: result.invitationId,
      gameId: snapshot.gameId,
      snapshot,
    });
    io.to(`user:${snapshot.white.id}`)
      .to(`user:${snapshot.black.id}`)
      .emit('game:matched', { gameId: snapshot.gameId, snapshot });
    res.status(201).json({ snapshot });
  });

  app.get('/api/v1/profiles/:handle', async (req: Request, res: Response) => {
    const handle = typeof req.params.handle === 'string' ? req.params.handle.trim() : '';
    if (!handle || handle.length > 40) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid handle.');
      return;
    }
    const profile = await repo.getPublicProfileByHandle(handle);
    if (!profile) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Player profile not found.');
      return;
    }
    res.status(200).json(profile);
  });

  app.put('/api/v1/me/profile', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const parsed = ProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid profile details.');
      return;
    }
    const updated = await repo.updateOwnProfile(player.id, parsed.data);
    if (!updated) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Profile not found.');
      return;
    }
    res.status(200).json({ profile: updated });
  });

  app.get('/api/v1/leaderboards', async (req: Request, res: Response) => {
    const viewer = await optionalAuth(req);
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : 'blitz';
    const categoryParsed = RatingCategorySchema.safeParse(rawCategory);
    if (!categoryParsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid rating category.');
      return;
    }
    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 40) : undefined;
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20),
    );
    const data = await repo.getLeaderboard({
      category: categoryParsed.data,
      search,
      page,
      limit,
      viewerId: viewer?.id,
    });
    res.status(200).json(data);
  });

  app.get('/api/v1/history', async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const rawMode = typeof req.query.mode === 'string' ? req.query.mode : undefined;
    const mode = rawMode === 'public' || rawMode === 'private' ? rawMode : undefined;
    const rawRated = typeof req.query.rated === 'string' ? req.query.rated : undefined;
    const rated = rawRated === 'true' ? true : rawRated === 'false' ? false : undefined;
    const rawResult = typeof req.query.result === 'string' ? req.query.result : undefined;
    const resultFilter =
      rawResult === 'win' || rawResult === 'loss' || rawResult === 'draw' ? rawResult : undefined;
    const rawCat = typeof req.query.category === 'string' ? req.query.category : undefined;
    const catParsed = rawCat ? RatingCategorySchema.safeParse(rawCat) : null;
    const category = catParsed?.success ? catParsed.data : undefined;
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20),
    );
    const history = await repo.getMatchHistory({
      playerId: player.id,
      mode,
      rated,
      resultFilter,
      category,
      page,
      limit,
    });
    res.status(200).json(history);
  });

  // ---------------------------------------------------------------------------
  // Gate G5: Player Reporting, RBAC, Admin & Fair-Play Endpoints
  // ---------------------------------------------------------------------------

  const requireStaff = async (req: Request, res: Response, allowedRoles: readonly StaffRole[]) => {
    const player = await requireAuth(req, res);
    if (!player) return null;
    const role = await adminRepo.getStaffRole(player.id);
    if (!allowedRoles.includes(role)) {
      sendError(res, 403, 'NOT_AUTHORIZED', 'Insufficient permissions.');
      return null;
    }
    return { player, role };
  };

  const enforceSanctionDisconnect = (playerId: string, kind: string) => {
    if (kind === 'online_suspension' || kind === 'account_ban') {
      verifier.invalidatePlayer?.(playerId);
      io.in(`user:${playerId}`).disconnectSockets(true);
    }
  };

  const reportLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many reports submitted. Please wait before submitting another.',
      },
    },
  });

  app.post('/api/v1/reports', reportLimiter, async (req: Request, res: Response) => {
    const player = await requireAuth(req, res);
    if (!player) return;
    const parsed = CreateReportSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid report details.');
      return;
    }
    const created = await adminRepo.createReport({
      reporterId: player.id,
      targetHandle: parsed.data.targetHandle,
      gameId: parsed.data.gameId,
      category: parsed.data.category,
      description: parsed.data.description,
    });
    if (!created.ok) {
      sendError(res, created.code === 'RATE_LIMITED' ? 429 : 400, created.code, created.message);
      return;
    }
    res.status(201).json({ reportId: created.reportId });
  });

  app.get('/api/v1/admin/overview', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const overview = await adminRepo.getAdminOverview(Date.now() - startedAtMs, repo.mode);
    res.status(200).json(overview);
  });

  app.get('/api/v1/admin/users', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 40) : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const users = await adminRepo.searchAdminUsers({ query, status, limit: 50 });
    res.status(200).json({ users });
  });

  app.get('/api/v1/admin/users/:id', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const userId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(userId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid user identifier.');
      return;
    }
    const detail = await adminRepo.getAdminUserDetail(userId);
    if (!detail) {
      sendError(res, 404, 'VALIDATION_ERROR', 'User not found.');
      return;
    }
    res.status(200).json(detail);
  });

  app.post('/api/v1/admin/sanctions', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const parsed = CreateSanctionSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid sanction payload.');
      return;
    }
    if (parsed.data.playerId === staff.player.id) {
      sendError(res, 400, 'VALIDATION_ERROR', 'You cannot sanction your own account.');
      return;
    }
    const result = await adminRepo.issueSanction({
      actorId: staff.player.id,
      playerId: parsed.data.playerId,
      kind: parsed.data.kind,
      reason: parsed.data.reason,
      endsAt: parsed.data.endsAt,
      reportId: parsed.data.reportId,
    });
    if (!result.ok) {
      sendError(res, 400, 'VALIDATION_ERROR', result.message);
      return;
    }
    enforceSanctionDisconnect(parsed.data.playerId, parsed.data.kind);
    res.status(201).json({ sanctionId: result.sanctionId });
  });

  app.post('/api/v1/admin/sanctions/:id/revoke', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const sanctionId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(sanctionId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid sanction identifier.');
      return;
    }
    const parsed = RevokeSanctionSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Revocation reason is required.');
      return;
    }
    const revoked = await adminRepo.revokeSanction({
      actorId: staff.player.id,
      sanctionId,
      reason: parsed.data.reason,
    });
    if (!revoked) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Active sanction not found.');
      return;
    }
    res.status(200).json({ ok: true });
  });

  app.get('/api/v1/admin/games', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const flaggedOnly = req.query.flagged === 'true';
    const games = await adminRepo.getAdminMatches({ status, flaggedOnly, limit: 50 });
    res.status(200).json({ games });
  });

  app.get('/api/v1/admin/reports', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const reports = await adminRepo.getAdminReports({ status, limit: 50 });
    res.status(200).json({ reports });
  });

  app.post('/api/v1/admin/reports/:id/resolve', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const reportId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(reportId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid report identifier.');
      return;
    }
    const parsed = ResolveReportSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid report resolution payload.');
      return;
    }
    const resolved = await adminRepo.resolveAdminReport({
      actorId: staff.player.id,
      reportId,
      input: parsed.data,
    });
    if (!resolved.ok) {
      sendError(res, 404, 'VALIDATION_ERROR', resolved.message);
      return;
    }
    if (resolved.targetId && resolved.sanctionKind) {
      enforceSanctionDisconnect(resolved.targetId, resolved.sanctionKind);
    }
    res.status(200).json({ ok: true });
  });

  app.get('/api/v1/admin/fair-play', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const flags = await adminRepo.getFairPlayFlags({ status, limit: 50 });
    res.status(200).json({ flags });
  });

  app.post('/api/v1/admin/fair-play/:id/review', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['moderator', 'admin']);
    if (!staff) return;
    const flagId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(flagId)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid flag identifier.');
      return;
    }
    const parsed = ReviewFairPlayFlagSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid review payload.');
      return;
    }
    const ok = await adminRepo.reviewFairPlayFlag({
      actorId: staff.player.id,
      flagId,
      status: parsed.data.status,
      reason: parsed.data.reason,
    });
    if (!ok) {
      sendError(res, 404, 'VALIDATION_ERROR', 'Fair-play flag not found.');
      return;
    }
    res.status(200).json({ ok: true });
  });

  app.get('/api/v1/admin/settings', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['admin']);
    if (!staff) return;
    const settings = await adminRepo.getSystemSettings();
    res.status(200).json({ settings });
  });

  app.put('/api/v1/admin/settings', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['admin']);
    if (!staff) return;
    const parsed = SystemSettingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid system settings payload.');
      return;
    }
    const settings = await adminRepo.updateSystemSettings(staff.player.id, parsed.data);
    res.status(200).json({ settings });
  });

  app.get('/api/v1/admin/audit', async (req: Request, res: Response) => {
    const staff = await requireStaff(req, res, ['admin']);
    if (!staff) return;
    const logs = await adminRepo.getAdminAuditLog(50);
    res.status(200).json({ logs });
  });

  app.use((_req: Request, res: Response) => {
    sendError(res, 404, 'VALIDATION_ERROR', 'Route not found');
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message === 'ORIGIN_NOT_ALLOWED') {
      sendError(res, 403, 'NOT_AUTHORIZED', 'Origin not permitted');
      return;
    }
    sendError(res, 500, 'INTERNAL_ERROR', 'Unexpected server error');
  });

  return { app, httpServer, io, coordinator, matchmaking, adminRepo };
}

/**
 * Compatibility helper preserved from G0 tests.
 */
export function createApp(
  env: ServerEnv,
  repo?: GameRepository,
  verifier?: TokenVerifier,
): Express {
  const dummyRepo =
    repo ??
    ({
      mode: 'memory',
      countActiveGames: async () => 0,
    } as unknown as GameRepository);
  const dummyVerifier =
    verifier ??
    ({
      verifyToken: async () => null,
    } as TokenVerifier);
  return createServerBundle({ env, repo: dummyRepo, verifier: dummyVerifier }).app;
}

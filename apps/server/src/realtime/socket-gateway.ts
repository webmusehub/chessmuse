import type { Server as SocketIOServer, Socket } from 'socket.io';
import {
  GameDrawClaimSchema,
  GameDrawOfferSchema,
  GameDrawResponseSchema,
  GameRematchSchema,
  GameResignSchema,
  GameResumeSchema,
  MatchReadySchema,
  MoveIntentSchema,
  QueueJoinSchema,
  type CommandAck,
} from '@chessmuse/contracts';
import type { TokenVerifier } from '../modules/auth/token-verifier.js';
import type { PlayerProfileRecord } from '../infrastructure/repository.js';
import type { GameCoordinator } from '../modules/games/game-coordinator.js';
import type { MatchmakingService } from '../modules/matchmaking/matchmaking-service.js';
import type { FairPlayService } from '../modules/fair-play/fair-play-service.js';

interface SocketSessionData {
  player: PlayerProfileRecord;
  commandTimestamps: number[];
}

function isRateLimited(data: SocketSessionData, nowMs: number): boolean {
  const windowStart = nowMs - 5000;
  data.commandTimestamps = data.commandTimestamps.filter((t) => t >= windowStart);
  if (data.commandTimestamps.length >= 25) {
    return true;
  }
  data.commandTimestamps.push(nowMs);
  return false;
}

export function attachSocketGateway(params: {
  io: SocketIOServer;
  verifier: TokenVerifier;
  coordinator: GameCoordinator;
  matchmaking: MatchmakingService;
  fairPlay?: FairPlayService;
  isMaintenanceMode?: () => Promise<boolean>;
}): void {
  const { io, verifier, coordinator, matchmaking, fairPlay, isMaintenanceMode } = params;

  io.use(async (socket, next) => {
    const rawToken =
      typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    if (!rawToken) {
      next(new Error('AUTH_REQUIRED'));
      return;
    }

    try {
      const player = await verifier.verifyToken(rawToken);
      if (!player) {
        next(new Error('AUTH_INVALID'));
        return;
      }
      (socket.data as SocketSessionData).player = player;
      (socket.data as SocketSessionData).commandTimestamps = [];
      next();
    } catch {
      next(new Error('AUTH_UNAVAILABLE'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const session = socket.data as SocketSessionData;
    const { player } = session;

    void socket.join(`user:${player.id}`);
    socket.emit('server:ready', {
      status: 'connected',
      playerId: player.id,
      handle: player.handle,
    });

    const guardRateLimit = (ack?: (res: CommandAck) => void): boolean => {
      if (isRateLimited(session, Date.now())) {
        ack?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many commands. Slow down briefly.',
        });
        return true;
      }
      return false;
    };

    socket.on('queue:join', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      if (isMaintenanceMode && (await isMaintenanceMode())) {
        ack?.({
          ok: false,
          code: 'TEMPORARILY_UNAVAILABLE',
          message: 'Online matchmaking is temporarily paused for maintenance.',
        });
        return;
      }
      const parsed = QueueJoinSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid queue parameters.' });
        return;
      }
      const res = await matchmaking.joinQueue({
        playerId: player.id,
        handle: player.handle,
        presetId: parsed.data.presetId,
        rated: parsed.data.rated,
      });
      if (!res.ok) {
        ack?.({ ok: false, code: res.code, message: res.message });
        return;
      }
      ack?.({ ok: true });
    });

    socket.on('queue:cancel', async (_raw: unknown, ack?: (res: CommandAck) => void) => {
      await matchmaking.cancelQueue(player.id);
      ack?.({ ok: true });
    });

    socket.on('match:ready', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      const parsed = MatchReadySchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid readiness payload.' });
        return;
      }
      const res = await matchmaking.confirmReady({
        playerId: player.id,
        reservationId: parsed.data.reservationId,
        ready: parsed.data.ready,
      });
      if (!res.ok) {
        ack?.({
          ok: false,
          code: 'VALIDATION_ERROR',
          message: res.message ?? 'Invalid readiness.',
        });
        return;
      }
      ack?.({ ok: true });
    });

    socket.on('game:resume', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      const parsed = GameResumeSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid game ID.' });
        return;
      }
      const snapshot = await coordinator.getAuthorizedSnapshot(player.id, parsed.data.gameId);
      if (!snapshot) {
        ack?.({ ok: false, code: 'NOT_AUTHORIZED', message: 'Game not found or access denied.' });
        return;
      }
      void socket.join(`game:${snapshot.gameId}`);
      ack?.({ ok: true, version: snapshot.version, snapshot });
    });

    socket.on('game:move', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      const parsed = MoveIntentSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid move payload.' });
        return;
      }
      const res = await coordinator.submitMove(player.id, parsed.data);
      if (!res.ok && fairPlay) {
        if (res.code === 'ILLEGAL_MOVE') {
          fairPlay.recordInvalidMove(player.id, parsed.data.gameId, res.message);
        } else if (res.code === 'NOT_AUTHORIZED') {
          fairPlay.recordUnauthorizedAction(player.id, parsed.data.gameId, 'move');
        } else if (res.code === 'VALIDATION_ERROR' && res.message.includes('reused')) {
          fairPlay.recordDuplicateCommandAbuse(player.id, parsed.data.gameId);
        }
      }
      ack?.(res);
    });

    socket.on('game:resign', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      const parsed = GameResignSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid resign payload.' });
        return;
      }
      const res = await coordinator.resignGame(player.id, parsed.data);
      if (res.ok && res.snapshot && fairPlay) {
        fairPlay.recordRapidAbandonment(player.id, parsed.data.gameId, res.snapshot.ply);
      }
      ack?.(res);
    });

    socket.on('game:draw_offer', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      const parsed = GameDrawOfferSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid draw offer payload.' });
        return;
      }
      const res = await coordinator.offerDraw(player.id, parsed.data);
      ack?.(res);
    });

    socket.on('game:draw_response', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      const parsed = GameDrawResponseSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid draw response payload.' });
        return;
      }
      const res = await coordinator.respondDraw(player.id, parsed.data);
      ack?.(res);
    });

    socket.on('game:draw_claim', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      if (guardRateLimit(ack)) return;
      const parsed = GameDrawClaimSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid draw claim payload.' });
        return;
      }
      const res = await coordinator.claimDraw(player.id, parsed.data);
      ack?.(res);
    });

    socket.on('game:rematch', async (raw: unknown, ack?: (res: CommandAck) => void) => {
      const parsed = GameRematchSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid rematch payload.' });
        return;
      }
      const res = await coordinator.requestRematch(player.id, parsed.data.gameId);
      if (res.status === 'accepted' && res.newGame) {
        io.to(`user:${res.newGame.white.id}`)
          .to(`user:${res.newGame.black.id}`)
          .emit('game:matched', { gameId: res.newGame.gameId, snapshot: res.newGame });
        io.to(`game:${parsed.data.gameId}`).emit('game:rematch_status', {
          gameId: parsed.data.gameId,
          status: 'accepted',
          newGameId: res.newGame.gameId,
        });
        ack?.({ ok: true, snapshot: res.newGame });
        return;
      }
      if (res.status === 'pending') {
        io.to(`game:${parsed.data.gameId}`).emit('game:rematch_status', {
          gameId: parsed.data.gameId,
          status: 'pending',
        });
        ack?.({ ok: true });
        return;
      }
      ack?.({ ok: false, code: 'VALIDATION_ERROR', message: res.reason ?? 'Rematch unavailable.' });
    });

    socket.on('disconnect', () => {
      void matchmaking.handleDisconnect(player.id);
    });

    socket.on('invite:watch', (raw: unknown, ack?: (res: CommandAck) => void) => {
      const invitationId =
        typeof raw === 'object' && raw !== null && 'invitationId' in raw
          ? (raw as { invitationId?: unknown }).invitationId
          : undefined;
      if (typeof invitationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(invitationId)) {
        ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid invitation identifier.' });
        return;
      }
      void socket.join(`invite:${invitationId}`);
      ack?.({ ok: true });
    });
  });
}

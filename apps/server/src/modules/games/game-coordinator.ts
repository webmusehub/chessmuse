import { randomUUID } from 'node:crypto';
import type {
  CommandAck,
  GameDrawClaimInput,
  GameDrawOfferInput,
  GameDrawResponseInput,
  GameResignInput,
  GameSnapshot,
  MoveIntent,
  TimeControlPresetId,
} from '@chessmuse/contracts';
import { TIME_CONTROL_PRESETS } from '@chessmuse/contracts';
import {
  canClaimDrawWithIntendedMove,
  getDrawClaimEligibility,
  resolveTimeoutResult,
  validateAndApplyMove,
} from '@chessmuse/chess-domain';
import {
  hashCommandPayload,
  toGameSnapshot,
  type GameRepository,
  type StoredGameRecord,
} from '../../infrastructure/repository.js';

export interface MonotonicClock {
  nowMs(): number;
  epochMs(): number;
}

export const systemClock: MonotonicClock = {
  nowMs: () => performance.now(),
  epochMs: () => Date.now(),
};

interface ActiveGameRuntime {
  readonly gameId: string;
  anchorMonotonicMs: number;
  anchorRemainingMs: number;
  activeColor: 'w' | 'b';
  timeoutTimer: ReturnType<typeof setTimeout> | null;
}

interface RematchState {
  readonly expiresAtMs: number;
  readonly requesters: Set<string>;
}

export type SnapshotPublisher = (gameId: string, snapshot: GameSnapshot) => void;

export class GameCoordinator {
  private readonly repo: GameRepository;
  private readonly clock: MonotonicClock;
  private readonly startAnchorDelayMs: number;
  private readonly onSnapshot?: SnapshotPublisher;

  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly runtimes = new Map<string, ActiveGameRuntime>();
  private readonly rematches = new Map<string, RematchState>();

  constructor(params: {
    repo: GameRepository;
    clock?: MonotonicClock;
    startAnchorDelayMs?: number;
    onSnapshot?: SnapshotPublisher;
  }) {
    this.repo = params.repo;
    this.clock = params.clock ?? systemClock;
    this.startAnchorDelayMs = params.startAnchorDelayMs ?? 3000;
    this.onSnapshot = params.onSnapshot;
  }

  private serialize<T>(gameId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(gameId) ?? Promise.resolve();
    const next = prev.then(task, task);
    this.queues.set(
      gameId,
      next.finally(() => {
        if (this.queues.get(gameId) === next) {
          this.queues.delete(gameId);
        }
      }),
    );
    return next;
  }

  async createMatchedGame(params: {
    whiteId: string;
    blackId: string;
    presetId: TimeControlPresetId;
    mode: 'public' | 'private';
    rated: boolean;
  }): Promise<GameSnapshot> {
    const preset = TIME_CONTROL_PRESETS[params.presetId];
    const nowEpoch = this.clock.epochMs();
    const nowMono = this.clock.nowMs();
    const anchorEpoch = nowEpoch + this.startAnchorDelayMs;
    const anchorMono = nowMono + this.startAnchorDelayMs;

    const created = await this.repo.createGameWithSeats({
      whiteId: params.whiteId,
      blackId: params.blackId,
      mode: params.mode,
      category: preset.category,
      rated: params.rated,
      baseMs: preset.baseMs,
      incrementMs: preset.incrementMs,
      clockAnchorMs: anchorEpoch,
    });

    const runtime: ActiveGameRuntime = {
      gameId: created.gameId,
      anchorMonotonicMs: anchorMono,
      anchorRemainingMs: preset.baseMs,
      activeColor: 'w',
      timeoutTimer: null,
    };
    this.runtimes.set(created.gameId, runtime);
    this.scheduleTimeout(created.gameId, runtime);

    return toGameSnapshot(created, nowEpoch);
  }

  /**
   * Registers a game created outside Matchmaking (such as a redeemed private invitation)
   * so its authoritative monotonic clock and timeout timer are active immediately.
   */
  registerExternalGame(created: StoredGameRecord): GameSnapshot {
    const nowEpoch = this.clock.epochMs();
    const nowMono = this.clock.nowMs();
    const remainingAnchorOffset = Math.max(0, (created.clockAnchorMs ?? nowEpoch) - nowEpoch);
    const runtime: ActiveGameRuntime = {
      gameId: created.gameId,
      anchorMonotonicMs: nowMono + remainingAnchorOffset,
      anchorRemainingMs: created.baseMs,
      activeColor: 'w',
      timeoutTimer: null,
    };
    this.runtimes.set(created.gameId, runtime);
    this.scheduleTimeout(created.gameId, runtime);
    return toGameSnapshot(created, nowEpoch);
  }

  async getAuthorizedSnapshot(actorId: string, gameId: string): Promise<GameSnapshot | null> {
    const game = await this.repo.getGame(gameId);
    if (!game) return null;
    if (game.whiteId !== actorId && game.blackId !== actorId) {
      return null;
    }
    return this.buildProjectedSnapshot(game);
  }

  private buildProjectedSnapshot(game: StoredGameRecord): GameSnapshot {
    const nowEpoch = this.clock.epochMs();
    if (game.status !== 'active') {
      return toGameSnapshot(game, nowEpoch);
    }
    const runtime = this.runtimes.get(game.gameId);
    if (!runtime) {
      return toGameSnapshot(game, nowEpoch);
    }
    const nowMono = this.clock.nowMs();
    const elapsed = Math.max(0, Math.round(nowMono - runtime.anchorMonotonicMs));
    const remaining = Math.max(0, runtime.anchorRemainingMs - elapsed);
    return {
      ...toGameSnapshot(game, nowEpoch),
      whiteMs: game.activeColor === 'w' ? remaining : game.whiteMs,
      blackMs: game.activeColor === 'b' ? remaining : game.blackMs,
    };
  }

  private scheduleTimeout(gameId: string, runtime: ActiveGameRuntime): void {
    if (runtime.timeoutTimer) {
      clearTimeout(runtime.timeoutTimer);
      runtime.timeoutTimer = null;
    }
    const delay = Math.max(
      0,
      Math.ceil(runtime.anchorMonotonicMs + runtime.anchorRemainingMs - this.clock.nowMs()),
    );
    runtime.timeoutTimer = setTimeout(() => {
      void this.processTimeout(gameId);
    }, delay);
  }

  private clearRuntime(gameId: string): void {
    const runtime = this.runtimes.get(gameId);
    if (runtime?.timeoutTimer) {
      clearTimeout(runtime.timeoutTimer);
    }
    this.runtimes.delete(gameId);
  }

  private checkDeadlineExpired(
    game: StoredGameRecord,
    receiptMono: number,
  ): {
    expired: boolean;
    remainingMs: number;
  } {
    const runtime = this.runtimes.get(game.gameId);
    if (!runtime) {
      return {
        expired: false,
        remainingMs: game.activeColor === 'w' ? game.whiteMs : game.blackMs,
      };
    }
    if (receiptMono < runtime.anchorMonotonicMs) {
      return { expired: false, remainingMs: runtime.anchorRemainingMs };
    }
    const elapsed = Math.max(0, Math.round(receiptMono - runtime.anchorMonotonicMs));
    const remaining = Math.max(0, runtime.anchorRemainingMs - elapsed);
    const deadline = runtime.anchorMonotonicMs + runtime.anchorRemainingMs;
    return {
      expired: receiptMono >= deadline || remaining <= 0,
      remainingMs: remaining,
    };
  }

  async processTimeout(gameId: string): Promise<void> {
    const receiptMono = this.clock.nowMs();
    const receiptEpoch = this.clock.epochMs();
    await this.serialize(gameId, async () => {
      const runtime = this.runtimes.get(gameId);
      if (!runtime) return;

      const deadline = runtime.anchorMonotonicMs + runtime.anchorRemainingMs;
      if (receiptMono < deadline) {
        this.scheduleTimeout(gameId, runtime);
        return;
      }

      const ack = await this.repo.runGameCommand({
        gameId,
        commandId: randomUUID(),
        actorId: null,
        commandType: 'timeout',
        requestHash: hashCommandPayload({ type: 'timeout', gameId }),
        expectedVersion: null,
        apply: (game) => {
          if (game.status !== 'active' || !game.activeColor) {
            return { ok: false, code: 'GAME_ENDED', message: 'Game already finished.' };
          }
          const timedOutSide = game.activeColor;
          const ucis = game.moves.map((m) => m.uci);
          const outcome = resolveTimeoutResult(ucis, timedOutSide, game.initialFen);
          return {
            ok: true,
            patch: {
              currentFen: game.currentFen,
              ply: game.ply,
              version: game.version + 1,
              whiteMs: timedOutSide === 'w' ? 0 : game.whiteMs,
              blackMs: timedOutSide === 'b' ? 0 : game.blackMs,
              activeColor: null,
              clockAnchorMs: null,
              pendingDrawBy: null,
              status: 'completed',
              result: outcome.result,
              termination: outcome.termination,
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        this.clearRuntime(gameId);
        this.onSnapshot?.(gameId, { ...ack.snapshot, serverTimeMs: receiptEpoch });
      }
    });
  }

  async submitMove(actorId: string, input: MoveIntent): Promise<CommandAck> {
    const receiptMono = this.clock.nowMs();
    const receiptEpoch = this.clock.epochMs();
    const requestHash = hashCommandPayload({
      type: 'move',
      gameId: input.gameId,
      expectedVersion: input.expectedVersion,
      from: input.from,
      to: input.to,
      promotion: input.promotion ?? null,
    });

    return this.serialize(input.gameId, async () => {
      const ack = await this.repo.runGameCommand({
        gameId: input.gameId,
        commandId: input.commandId,
        actorId,
        commandType: 'move',
        requestHash,
        expectedVersion: input.expectedVersion,
        apply: (game) => {
          if (game.whiteId !== actorId && game.blackId !== actorId) {
            return { ok: false, code: 'NOT_AUTHORIZED', message: 'Not a participant.' };
          }
          if (game.status !== 'active' || !game.activeColor) {
            return { ok: false, code: 'GAME_ENDED', message: 'Game has already ended.' };
          }
          const runtime = this.runtimes.get(game.gameId);
          if (runtime && receiptMono < runtime.anchorMonotonicMs) {
            return { ok: false, code: 'NOT_STARTED', message: 'Match has not started yet.' };
          }

          // Deadline precedence: command at or after deadline loses to timeout.
          const clockCheck = this.checkDeadlineExpired(game, receiptMono);
          if (clockCheck.expired) {
            const ucis = game.moves.map((m) => m.uci);
            const outcome = resolveTimeoutResult(ucis, game.activeColor, game.initialFen);
            return {
              ok: true,
              patch: {
                currentFen: game.currentFen,
                ply: game.ply,
                version: game.version + 1,
                whiteMs: game.activeColor === 'w' ? 0 : game.whiteMs,
                blackMs: game.activeColor === 'b' ? 0 : game.blackMs,
                activeColor: null,
                clockAnchorMs: null,
                pendingDrawBy: null,
                status: 'completed',
                result: outcome.result,
                termination: outcome.termination,
              },
            };
          }

          if (input.expectedVersion !== game.version) {
            return {
              ok: false,
              code: 'STALE_VERSION',
              message: `Expected version ${game.version}, received ${input.expectedVersion}.`,
            };
          }

          const actorColor: 'w' | 'b' = game.whiteId === actorId ? 'w' : 'b';
          if (game.activeColor !== actorColor) {
            return { ok: false, code: 'NOT_YOUR_TURN', message: 'It is not your turn.' };
          }

          const ucis = game.moves.map((m) => m.uci);
          const validation = validateAndApplyMove(
            ucis,
            { from: input.from, to: input.to, promotion: input.promotion },
            game.initialFen,
          );
          if (!validation.ok) {
            return {
              ok: false,
              code: 'ILLEGAL_MOVE',
              message:
                validation.reason === 'PROMOTION_REQUIRED'
                  ? 'Promotion piece selection is required.'
                  : 'Illegal move.',
            };
          }

          const nextWhiteMs =
            actorColor === 'w'
              ? clockCheck.remainingMs + (validation.terminalResult ? 0 : game.incrementMs)
              : game.whiteMs;
          const nextBlackMs =
            actorColor === 'b'
              ? clockCheck.remainingMs + (validation.terminalResult ? 0 : game.incrementMs)
              : game.blackMs;

          const isTerminal = validation.terminalResult !== null;
          const nextTurn: 'w' | 'b' | null = isTerminal ? null : validation.turnAfter;

          // Clear pending opponent draw offer when opponent moves
          const nextPendingDraw =
            game.pendingDrawBy && game.pendingDrawBy !== actorId ? null : game.pendingDrawBy;

          return {
            ok: true,
            patch: {
              currentFen: validation.move.fenAfter,
              ply: validation.move.ply,
              version: game.version + 1,
              whiteMs: nextWhiteMs,
              blackMs: nextBlackMs,
              activeColor: nextTurn,
              clockAnchorMs: isTerminal ? null : receiptEpoch,
              pendingDrawBy: isTerminal ? null : nextPendingDraw,
              status: isTerminal ? 'completed' : 'active',
              result: validation.terminalResult ? validation.terminalResult.result : null,
              termination: validation.terminalResult ? validation.terminalResult.termination : null,
              appendedMove: {
                ply: validation.move.ply,
                uci: validation.move.uci,
                san: validation.move.san,
                fenAfter: validation.move.fenAfter,
                whiteMs: nextWhiteMs,
                blackMs: nextBlackMs,
                playerId: actorId,
              },
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        const snap = ack.snapshot;
        if (snap.status !== 'active') {
          this.clearRuntime(input.gameId);
        } else if (snap.activeColor) {
          const runtime = this.runtimes.get(input.gameId);
          if (runtime) {
            runtime.anchorMonotonicMs = receiptMono;
            runtime.activeColor = snap.activeColor;
            runtime.anchorRemainingMs = snap.activeColor === 'w' ? snap.whiteMs : snap.blackMs;
            this.scheduleTimeout(input.gameId, runtime);
          }
        }
        this.onSnapshot?.(input.gameId, snap);
      }

      return ack;
    });
  }

  async resignGame(actorId: string, input: GameResignInput): Promise<CommandAck> {
    const receiptMono = this.clock.nowMs();
    const requestHash = hashCommandPayload({
      type: 'resign',
      gameId: input.gameId,
      expectedVersion: input.expectedVersion,
    });

    return this.serialize(input.gameId, async () => {
      const ack = await this.repo.runGameCommand({
        gameId: input.gameId,
        commandId: input.commandId,
        actorId,
        commandType: 'resign',
        requestHash,
        expectedVersion: input.expectedVersion,
        apply: (game) => {
          if (game.whiteId !== actorId && game.blackId !== actorId) {
            return { ok: false, code: 'NOT_AUTHORIZED', message: 'Not a participant.' };
          }
          if (game.status !== 'active') {
            return { ok: false, code: 'GAME_ENDED', message: 'Game has already ended.' };
          }
          const runtime = this.runtimes.get(game.gameId);
          if (runtime && receiptMono < runtime.anchorMonotonicMs) {
            return { ok: false, code: 'NOT_STARTED', message: 'Match has not started yet.' };
          }
          const result = game.whiteId === actorId ? '0-1' : '1-0';
          return {
            ok: true,
            patch: {
              currentFen: game.currentFen,
              ply: game.ply,
              version: game.version + 1,
              whiteMs: game.whiteMs,
              blackMs: game.blackMs,
              activeColor: null,
              clockAnchorMs: null,
              pendingDrawBy: null,
              status: 'completed',
              result,
              termination: 'resign',
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        this.clearRuntime(input.gameId);
        this.onSnapshot?.(input.gameId, ack.snapshot);
      }
      return ack;
    });
  }

  async offerDraw(actorId: string, input: GameDrawOfferInput): Promise<CommandAck> {
    const receiptMono = this.clock.nowMs();
    const requestHash = hashCommandPayload({
      type: 'offer_draw',
      gameId: input.gameId,
      expectedVersion: input.expectedVersion,
    });

    return this.serialize(input.gameId, async () => {
      const ack = await this.repo.runGameCommand({
        gameId: input.gameId,
        commandId: input.commandId,
        actorId,
        commandType: 'offer_draw',
        requestHash,
        expectedVersion: input.expectedVersion,
        apply: (game) => {
          if (game.whiteId !== actorId && game.blackId !== actorId) {
            return { ok: false, code: 'NOT_AUTHORIZED', message: 'Not a participant.' };
          }
          if (game.status !== 'active') {
            return { ok: false, code: 'GAME_ENDED', message: 'Game has already ended.' };
          }
          const runtime = this.runtimes.get(game.gameId);
          if (runtime && receiptMono < runtime.anchorMonotonicMs) {
            return { ok: false, code: 'NOT_STARTED', message: 'Match has not started yet.' };
          }
          if (game.ply < 2) {
            return {
              ok: false,
              code: 'INVALID_CLAIM',
              message: 'Draw offers require at least one move by each player.',
            };
          }
          if (game.pendingDrawBy !== null) {
            return {
              ok: false,
              code: 'INVALID_CLAIM',
              message: 'A draw offer is already pending.',
            };
          }
          return {
            ok: true,
            patch: {
              currentFen: game.currentFen,
              ply: game.ply,
              version: game.version + 1,
              whiteMs: game.whiteMs,
              blackMs: game.blackMs,
              activeColor: game.activeColor,
              clockAnchorMs: game.clockAnchorMs,
              pendingDrawBy: actorId,
              status: 'active',
              result: null,
              termination: null,
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        this.onSnapshot?.(input.gameId, ack.snapshot);
      }
      return ack;
    });
  }

  async respondDraw(actorId: string, input: GameDrawResponseInput): Promise<CommandAck> {
    const requestHash = hashCommandPayload({
      type: input.accept ? 'accept_draw' : 'decline_draw',
      gameId: input.gameId,
      expectedVersion: input.expectedVersion,
      accept: input.accept,
    });

    return this.serialize(input.gameId, async () => {
      const ack = await this.repo.runGameCommand({
        gameId: input.gameId,
        commandId: input.commandId,
        actorId,
        commandType: input.accept ? 'accept_draw' : 'decline_draw',
        requestHash,
        expectedVersion: input.expectedVersion,
        apply: (game) => {
          if (game.whiteId !== actorId && game.blackId !== actorId) {
            return { ok: false, code: 'NOT_AUTHORIZED', message: 'Not a participant.' };
          }
          if (game.status !== 'active') {
            return { ok: false, code: 'GAME_ENDED', message: 'Game has already ended.' };
          }
          if (!game.pendingDrawBy || game.pendingDrawBy === actorId) {
            return {
              ok: false,
              code: 'INVALID_CLAIM',
              message: 'No valid opponent draw offer to respond to.',
            };
          }

          if (!input.accept) {
            return {
              ok: true,
              patch: {
                currentFen: game.currentFen,
                ply: game.ply,
                version: game.version + 1,
                whiteMs: game.whiteMs,
                blackMs: game.blackMs,
                activeColor: game.activeColor,
                clockAnchorMs: game.clockAnchorMs,
                pendingDrawBy: null,
                status: 'active',
                result: null,
                termination: null,
              },
            };
          }

          return {
            ok: true,
            patch: {
              currentFen: game.currentFen,
              ply: game.ply,
              version: game.version + 1,
              whiteMs: game.whiteMs,
              blackMs: game.blackMs,
              activeColor: null,
              clockAnchorMs: null,
              pendingDrawBy: null,
              status: 'completed',
              result: '1/2-1/2',
              termination: 'draw_agreement',
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        if (ack.snapshot.status !== 'active') {
          this.clearRuntime(input.gameId);
        }
        this.onSnapshot?.(input.gameId, ack.snapshot);
      }
      return ack;
    });
  }

  async claimDraw(actorId: string, input: GameDrawClaimInput): Promise<CommandAck> {
    const requestHash = hashCommandPayload({
      type: 'claim_draw',
      gameId: input.gameId,
      expectedVersion: input.expectedVersion,
      intendedMove: input.intendedMove ?? null,
    });

    return this.serialize(input.gameId, async () => {
      const ack = await this.repo.runGameCommand({
        gameId: input.gameId,
        commandId: input.commandId,
        actorId,
        commandType: 'claim_draw',
        requestHash,
        expectedVersion: input.expectedVersion,
        apply: (game) => {
          if (game.whiteId !== actorId && game.blackId !== actorId) {
            return { ok: false, code: 'NOT_AUTHORIZED', message: 'Not a participant.' };
          }
          if (game.status !== 'active' || !game.activeColor) {
            return { ok: false, code: 'GAME_ENDED', message: 'Game has already ended.' };
          }
          const actorColor: 'w' | 'b' = game.whiteId === actorId ? 'w' : 'b';
          if (game.activeColor !== actorColor) {
            return { ok: false, code: 'NOT_YOUR_TURN', message: 'Draw claims require your turn.' };
          }

          const ucis = game.moves.map((m) => m.uci);
          let termination: 'threefold_claim' | 'fifty_move_claim' | null = null;
          if (input.intendedMove) {
            termination = canClaimDrawWithIntendedMove(ucis, input.intendedMove, game.initialFen);
          } else {
            const elig = getDrawClaimEligibility(ucis, game.initialFen);
            if (elig.threefoldCurrent) termination = 'threefold_claim';
            else if (elig.fiftyMoveCurrent) termination = 'fifty_move_claim';
          }

          if (!termination) {
            return {
              ok: false,
              code: 'INVALID_CLAIM',
              message: 'Position does not qualify for threefold or 50-move draw claim.',
            };
          }

          return {
            ok: true,
            patch: {
              currentFen: game.currentFen,
              ply: game.ply,
              version: game.version + 1,
              whiteMs: game.whiteMs,
              blackMs: game.blackMs,
              activeColor: null,
              clockAnchorMs: null,
              pendingDrawBy: null,
              status: 'completed',
              result: '1/2-1/2',
              termination,
            },
          };
        },
      });

      if (ack.ok && ack.snapshot) {
        this.clearRuntime(input.gameId);
        this.onSnapshot?.(input.gameId, ack.snapshot);
      }
      return ack;
    });
  }

  async requestRematch(
    actorId: string,
    gameId: string,
  ): Promise<{
    status: 'pending' | 'accepted' | 'rejected';
    newGame?: GameSnapshot;
    reason?: string;
  }> {
    const game = await this.repo.getGame(gameId);
    if (!game || (game.whiteId !== actorId && game.blackId !== actorId)) {
      return { status: 'rejected', reason: 'Not authorized.' };
    }
    if (game.status !== 'completed') {
      return { status: 'rejected', reason: 'Rematch requires a completed match.' };
    }

    const now = this.clock.epochMs();
    const existing = this.rematches.get(gameId);
    if (!existing || existing.expiresAtMs < now) {
      const state: RematchState = {
        expiresAtMs: now + 60_000,
        requesters: new Set([actorId]),
      };
      this.rematches.set(gameId, state);
      return { status: 'pending' };
    }

    existing.requesters.add(actorId);
    if (existing.requesters.size < 2) {
      return { status: 'pending' };
    }

    this.rematches.delete(gameId);
    const presetEntry = Object.values(TIME_CONTROL_PRESETS).find(
      (p) => p.baseMs === game.baseMs && p.incrementMs === game.incrementMs,
    );
    const presetId: TimeControlPresetId = presetEntry?.id ?? 'rapid_10_0';

    const newGame = await this.createMatchedGame({
      whiteId: game.blackId,
      blackId: game.whiteId,
      presetId,
      mode: game.mode,
      rated: false, // Rematches are casual per GAME_STATE.md §8
    });
    return { status: 'accepted', newGame };
  }

  async shutdown(): Promise<number> {
    for (const gameId of Array.from(this.runtimes.keys())) {
      this.clearRuntime(gameId);
    }
    return this.repo.abortAllActiveGamesOnStartup();
  }
}

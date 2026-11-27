import { randomUUID } from 'node:crypto';
import {
  TIME_CONTROL_PRESETS,
  type GameSnapshot,
  type MatchReservationEvent,
  type QueueStatusEvent,
  type TimeControlPresetId,
} from '@chessmuse/contracts';
import type { GameRepository } from '../../infrastructure/repository.js';
import type { GameCoordinator } from '../games/game-coordinator.js';

interface QueueEntry {
  readonly playerId: string;
  readonly handle: string;
  readonly presetId: TimeControlPresetId;
  readonly rated: boolean;
  readonly rating: number;
  readonly joinedAtMs: number;
}

interface Reservation {
  readonly reservationId: string;
  readonly presetId: TimeControlPresetId;
  readonly rated: boolean;
  readonly white: QueueEntry;
  readonly black: QueueEntry;
  readonly confirmedIds: Set<string>;
  readonly expiresAtMs: number;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface MatchmakingCallbacks {
  readonly onQueueStatus: (playerId: string, event: QueueStatusEvent) => void;
  readonly onReservation: (playerId: string, event: MatchReservationEvent) => void;
  readonly onMatched: (playerIds: readonly [string, string], snapshot: GameSnapshot) => void;
}

export class MatchmakingService {
  private readonly repo: GameRepository;
  private readonly coordinator: GameCoordinator;
  private readonly enabledPresets: Set<TimeControlPresetId>;
  private readonly rankedEnabled: boolean;
  private readonly maxActiveGames: number;
  private readonly reservationTimeoutMs: number;
  private readonly callbacks: MatchmakingCallbacks;
  private readonly randomFn: () => number;

  private readonly queue: QueueEntry[] = [];
  private readonly playerToReservationId = new Map<string, string>();
  private readonly reservations = new Map<string, Reservation>();
  private serialChain: Promise<unknown> = Promise.resolve();

  constructor(params: {
    repo: GameRepository;
    coordinator: GameCoordinator;
    enabledPresets: readonly TimeControlPresetId[];
    rankedEnabled: boolean;
    maxActiveGames: number;
    reservationTimeoutMs?: number;
    callbacks: MatchmakingCallbacks;
    randomFn?: () => number;
  }) {
    this.repo = params.repo;
    this.coordinator = params.coordinator;
    this.enabledPresets = new Set(params.enabledPresets);
    this.rankedEnabled = params.rankedEnabled;
    this.maxActiveGames = params.maxActiveGames;
    this.reservationTimeoutMs = params.reservationTimeoutMs ?? 15_000;
    this.callbacks = params.callbacks;
    this.randomFn = params.randomFn ?? Math.random;
  }

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.serialChain.then(fn, fn);
    this.serialChain = next.catch(() => {});
    return next;
  }

  async joinQueue(params: {
    playerId: string;
    handle: string;
    presetId: TimeControlPresetId;
    rated: boolean;
  }): Promise<
    | { ok: true }
    | { ok: false; code: 'NOT_AUTHORIZED' | 'RATE_LIMITED' | 'VALIDATION_ERROR'; message: string }
  > {
    return this.serialize(async () => {
      if (params.rated && !this.rankedEnabled) {
        return {
          ok: false,
          code: 'NOT_AUTHORIZED',
          message:
            'Public ranked matchmaking is disabled until Gate G4 ratings and moderation are verified.',
        };
      }
      if (!this.enabledPresets.has(params.presetId)) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: `Queue ${params.presetId} is not currently enabled.`,
        };
      }

      const activeSeat = await this.repo.getActiveSeatForPlayer(params.playerId);
      if (activeSeat) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'You already have an active online match.',
        };
      }

      if (this.playerToReservationId.has(params.playerId)) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'You already have a pending match reservation.',
        };
      }

      if (this.queue.some((q) => q.playerId === params.playerId)) {
        this.callbacks.onQueueStatus(params.playerId, {
          state: 'queued',
          presetId: params.presetId,
          rated: params.rated,
          joinedAtMs: Date.now(),
        });
        return { ok: true };
      }

      const activeCount = await this.repo.countActiveGames();
      if (activeCount + this.reservations.size >= this.maxActiveGames) {
        return {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Server match capacity reached. Please try again shortly or play Local/AI.',
        };
      }

      const nowMs = Date.now();
      const category = TIME_CONTROL_PRESETS[params.presetId].category;
      const rating = params.rated
        ? await this.repo.getPlayerRating(params.playerId, category)
        : 1200;

      const entry: QueueEntry = {
        playerId: params.playerId,
        handle: params.handle,
        presetId: params.presetId,
        rated: params.rated,
        rating,
        joinedAtMs: nowMs,
      };

      const opponentIdx = this.queue.findIndex((q) => {
        if (
          q.presetId !== params.presetId ||
          q.rated !== params.rated ||
          q.playerId === params.playerId
        ) {
          return false;
        }
        if (!params.rated) {
          return true;
        }
        const waitedSec = Math.max(0, (nowMs - q.joinedAtMs) / 1000);
        const maxDiff = Math.min(400, 100 + Math.floor(waitedSec / 10) * 100);
        return Math.abs(q.rating - entry.rating) <= maxDiff;
      });

      if (opponentIdx === -1) {
        this.queue.push(entry);
        this.callbacks.onQueueStatus(params.playerId, {
          state: 'queued',
          presetId: params.presetId,
          rated: params.rated,
          joinedAtMs: entry.joinedAtMs,
        });
        return { ok: true };
      }

      const [opponent] = this.queue.splice(opponentIdx, 1);
      if (!opponent) {
        this.queue.push(entry);
        return { ok: true };
      }

      const whiteFirst = this.randomFn() < 0.5;
      const white = whiteFirst ? entry : opponent;
      const black = whiteFirst ? opponent : entry;
      const reservationId = randomUUID();
      const expiresAtMs = Date.now() + this.reservationTimeoutMs;

      const timer = setTimeout(() => {
        void this.expireReservation(reservationId);
      }, this.reservationTimeoutMs);

      const reservation: Reservation = {
        reservationId,
        presetId: params.presetId,
        rated: params.rated,
        white,
        black,
        confirmedIds: new Set(),
        expiresAtMs,
        timer,
      };

      this.reservations.set(reservationId, reservation);
      this.playerToReservationId.set(white.playerId, reservationId);
      this.playerToReservationId.set(black.playerId, reservationId);

      this.callbacks.onQueueStatus(white.playerId, {
        state: 'reserved',
        presetId: params.presetId,
      });
      this.callbacks.onQueueStatus(black.playerId, {
        state: 'reserved',
        presetId: params.presetId,
      });

      this.callbacks.onReservation(white.playerId, {
        reservationId,
        presetId: params.presetId,
        rated: params.rated,
        expiresAtMs,
        opponentHandle: black.handle,
        yourColor: 'w',
      });
      this.callbacks.onReservation(black.playerId, {
        reservationId,
        presetId: params.presetId,
        rated: params.rated,
        expiresAtMs,
        opponentHandle: white.handle,
        yourColor: 'b',
      });

      return { ok: true };
    });
  }

  async cancelQueue(playerId: string): Promise<void> {
    await this.serialize(async () => {
      const idx = this.queue.findIndex((q) => q.playerId === playerId);
      if (idx !== -1) {
        this.queue.splice(idx, 1);
        this.callbacks.onQueueStatus(playerId, {
          state: 'cancelled',
          reason: 'Cancelled by player',
        });
      }

      const resId = this.playerToReservationId.get(playerId);
      if (resId) {
        await this.cancelReservationInternal(resId, playerId, 'Player cancelled');
      }
    });
  }

  async confirmReady(params: {
    playerId: string;
    reservationId: string;
    ready: boolean;
  }): Promise<{ ok: boolean; message?: string }> {
    return this.serialize(async () => {
      const reservation = this.reservations.get(params.reservationId);
      if (!reservation) {
        return { ok: false, message: 'Reservation expired or not found.' };
      }
      if (
        reservation.white.playerId !== params.playerId &&
        reservation.black.playerId !== params.playerId
      ) {
        return { ok: false, message: 'Not authorized for this reservation.' };
      }

      if (!params.ready) {
        await this.cancelReservationInternal(params.reservationId, params.playerId, 'Declined');
        return { ok: true };
      }

      reservation.confirmedIds.add(params.playerId);
      if (reservation.confirmedIds.size < 2) {
        return { ok: true };
      }

      clearTimeout(reservation.timer);
      this.reservations.delete(params.reservationId);
      this.playerToReservationId.delete(reservation.white.playerId);
      this.playerToReservationId.delete(reservation.black.playerId);

      const snapshot = await this.coordinator.createMatchedGame({
        whiteId: reservation.white.playerId,
        blackId: reservation.black.playerId,
        presetId: reservation.presetId,
        mode: 'public',
        rated: reservation.rated,
      });

      this.callbacks.onQueueStatus(reservation.white.playerId, {
        state: 'matched',
        presetId: reservation.presetId,
      });
      this.callbacks.onQueueStatus(reservation.black.playerId, {
        state: 'matched',
        presetId: reservation.presetId,
      });
      this.callbacks.onMatched([reservation.white.playerId, reservation.black.playerId], snapshot);

      return { ok: true };
    });
  }

  private async expireReservation(reservationId: string): Promise<void> {
    await this.serialize(async () => {
      await this.cancelReservationInternal(reservationId, null, 'Readiness timed out');
    });
  }

  private async cancelReservationInternal(
    reservationId: string,
    decliningPlayerId: string | null,
    reason: string,
  ): Promise<void> {
    const reservation = this.reservations.get(reservationId);
    if (!reservation) return;

    clearTimeout(reservation.timer);
    this.reservations.delete(reservationId);
    this.playerToReservationId.delete(reservation.white.playerId);
    this.playerToReservationId.delete(reservation.black.playerId);

    for (const entry of [reservation.white, reservation.black]) {
      const shouldRequeue =
        decliningPlayerId !== entry.playerId && reservation.confirmedIds.has(entry.playerId);

      if (shouldRequeue) {
        this.queue.unshift(entry);
        this.callbacks.onQueueStatus(entry.playerId, {
          state: 'queued',
          presetId: entry.presetId,
          rated: entry.rated,
          joinedAtMs: entry.joinedAtMs,
          reason: 'Opponent did not confirm readiness; returned to front of queue.',
        });
      } else {
        this.callbacks.onQueueStatus(entry.playerId, {
          state: 'cancelled',
          reason,
        });
      }
    }
  }

  async handleDisconnect(playerId: string): Promise<void> {
    await this.cancelQueue(playerId);
  }

  getQueueDepth(): number {
    return this.queue.length;
  }

  shutdown(): void {
    for (const r of this.reservations.values()) {
      clearTimeout(r.timer);
    }
    this.reservations.clear();
    this.playerToReservationId.clear();
    this.queue.length = 0;
  }
}

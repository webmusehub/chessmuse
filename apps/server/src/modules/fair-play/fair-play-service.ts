import type { FairPlayIndicator } from '@chessmuse/contracts';
import type { AdminRepository } from '../../infrastructure/admin-repository.js';

interface BurstTracker {
  timestamps: number[];
  lastFlaggedAt: number;
}

/**
 * Evidence-only fair-play indicator collector.
 * Records repeated suspicious command/abandonment patterns for human moderator review.
 * Never issues automatic bans or sanctions.
 */
export class FairPlayService {
  private readonly adminRepo: AdminRepository;
  private readonly counters = new Map<string, BurstTracker>();

  constructor(adminRepo: AdminRepository) {
    this.adminRepo = adminRepo;
  }

  private async recordBurst(params: {
    playerId: string;
    gameId?: string;
    indicator: FairPlayIndicator;
    severity: 'low' | 'medium' | 'high';
    threshold: number;
    windowMs: number;
    details: Record<string, unknown>;
  }): Promise<void> {
    const key = `${params.playerId}:${params.indicator}`;
    const now = Date.now();
    const tracker = this.counters.get(key) ?? { timestamps: [], lastFlaggedAt: 0 };
    tracker.timestamps = tracker.timestamps.filter((t) => t >= now - params.windowMs);
    tracker.timestamps.push(now);
    this.counters.set(key, tracker);

    if (
      tracker.timestamps.length >= params.threshold &&
      now - tracker.lastFlaggedAt >= params.windowMs
    ) {
      tracker.lastFlaggedAt = now;
      await this.adminRepo
        .recordFairPlayFlag({
          playerId: params.playerId,
          gameId: params.gameId ?? null,
          indicator: params.indicator,
          severity: params.severity,
          details: {
            ...params.details,
            countInWindow: tracker.timestamps.length,
            windowMs: params.windowMs,
          },
        })
        .catch(() => {
          // Never crash live gameplay if evidence logging fails.
        });
    }
  }

  recordInvalidMove(playerId: string, gameId: string, reason: string): void {
    void this.recordBurst({
      playerId,
      gameId,
      indicator: 'invalid_move_burst',
      severity: 'low',
      threshold: 6,
      windowMs: 60_000,
      details: { reason },
    });
  }

  recordDuplicateCommandAbuse(playerId: string, gameId: string): void {
    void this.recordBurst({
      playerId,
      gameId,
      indicator: 'duplicate_command_abuse',
      severity: 'medium',
      threshold: 5,
      windowMs: 60_000,
      details: { note: 'Command ID reused with mismatched payload or actor' },
    });
  }

  recordUnauthorizedAction(playerId: string, gameId: string, action: string): void {
    void this.recordBurst({
      playerId,
      gameId,
      indicator: 'unauthorized_action',
      severity: 'medium',
      threshold: 4,
      windowMs: 60_000,
      details: { action },
    });
  }

  recordRapidAbandonment(playerId: string, gameId: string, ply: number): void {
    if (ply > 6) return;
    void this.recordBurst({
      playerId,
      gameId,
      indicator: 'rapid_abandonment',
      severity: 'medium',
      threshold: 3,
      windowMs: 600_000,
      details: { ply },
    });
  }
}

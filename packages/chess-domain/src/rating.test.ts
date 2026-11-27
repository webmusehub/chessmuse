import { describe, expect, it } from 'vitest';
import {
  computeEloDelta,
  computeEloExpectedScore,
  computeMatchRatingUpdates,
  getRankingTier,
  isEligibleForRatedUpdate,
  MIN_RATING,
} from './rating.js';

describe('@chessmuse/chess-domain — Elo Rating & Tiers', () => {
  it('computes expected score and K=32 rounded deltas for win/loss/draw', () => {
    expect(computeEloExpectedScore(1200, 1200)).toBeCloseTo(0.5, 5);
    expect(computeEloDelta(1200, 1200, 1)).toBe(16);
    expect(computeEloDelta(1200, 1200, 0)).toBe(-16);
    expect(computeEloDelta(1200, 1200, 0.5)).toBe(0);

    const upset = computeMatchRatingUpdates({
      whiteRating: 1000,
      blackRating: 1400,
      result: '1-0',
    });
    expect(upset.whiteDelta).toBeGreaterThan(25);
    expect(upset.blackDelta).toBe(-upset.whiteDelta);
    expect(upset.whiteAfter).toBe(1000 + upset.whiteDelta);
  });

  it('enforces minimum rating floor of 100', () => {
    const floored = computeMatchRatingUpdates({
      whiteRating: 105,
      blackRating: 105,
      result: '0-1',
    });
    expect(floored.whiteAfter).toBe(MIN_RATING);
    expect(floored.whiteDelta).toBe(-5);
  });

  it('maps ratings to all 7 ChessMuse visual ranking tiers', () => {
    expect(getRankingTier(599)).toBe('Bronze');
    expect(getRankingTier(600)).toBe('Silver');
    expect(getRankingTier(1000)).toBe('Gold');
    expect(getRankingTier(1400)).toBe('Platinum');
    expect(getRankingTier(1800)).toBe('Diamond');
    expect(getRankingTier(2200)).toBe('Master');
    expect(getRankingTier(2500)).toBe('Legend');
  });

  it('allows rating updates only for completed public rated human matches', () => {
    expect(
      isEligibleForRatedUpdate({
        mode: 'public',
        rated: true,
        status: 'completed',
        result: '1-0',
        whiteId: 'a',
        blackId: 'b',
      }),
    ).toBe(true);

    // Excluded: private, casual, aborted, self-match
    expect(
      isEligibleForRatedUpdate({
        mode: 'private',
        rated: false,
        status: 'completed',
        result: '1-0',
        whiteId: 'a',
        blackId: 'b',
      }),
    ).toBe(false);
    expect(
      isEligibleForRatedUpdate({
        mode: 'public',
        rated: false,
        status: 'completed',
        result: '1-0',
        whiteId: 'a',
        blackId: 'b',
      }),
    ).toBe(false);
    expect(
      isEligibleForRatedUpdate({
        mode: 'public',
        rated: true,
        status: 'aborted',
        result: '*',
        whiteId: 'a',
        blackId: 'b',
      }),
    ).toBe(false);
  });
});

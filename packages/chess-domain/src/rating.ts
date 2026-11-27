import type { RatingCategory } from '@chessmuse/contracts';

export const INITIAL_RATING = 1200;
export const ELO_K_FACTOR = 32;
export const MIN_RATING = 100;
export const ELO_ALGORITHM_VERSION = 'elo_k32_v1';

export type RankingTier =
  'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master' | 'Legend';

/**
 * Maps a ChessMuse rating to its visual platform tier (not an official FIDE title).
 */
export function getRankingTier(rating: number): RankingTier {
  if (rating < 600) return 'Bronze';
  if (rating < 1000) return 'Silver';
  if (rating < 1400) return 'Gold';
  if (rating < 1800) return 'Platinum';
  if (rating < 2200) return 'Diamond';
  if (rating < 2500) return 'Master';
  return 'Legend';
}

/**
 * Standard Elo expected score: 1 / (1 + 10^((opponent - own) / 400)).
 */
export function computeEloExpectedScore(ownRating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - ownRating) / 400));
}

export function computeEloDelta(
  ownRating: number,
  opponentRating: number,
  score: 1 | 0.5 | 0,
  kFactor: number = ELO_K_FACTOR,
): number {
  const expected = computeEloExpectedScore(ownRating, opponentRating);
  return Math.round(kFactor * (score - expected));
}

export interface RatedMatchUpdate {
  readonly whiteBefore: number;
  readonly whiteAfter: number;
  readonly whiteDelta: number;
  readonly whiteScore: 1 | 0.5 | 0;
  readonly blackBefore: number;
  readonly blackAfter: number;
  readonly blackDelta: number;
  readonly blackScore: 1 | 0.5 | 0;
  readonly kFactor: number;
  readonly algorithmVersion: string;
}

/**
 * Computes atomic Elo updates for both players using pre-finalization ratings
 * and enforcing the minimum rating floor (100).
 */
export function computeMatchRatingUpdates(params: {
  readonly whiteRating: number;
  readonly blackRating: number;
  readonly result: '1-0' | '0-1' | '1/2-1/2';
  readonly kFactor?: number;
}): RatedMatchUpdate {
  const k = params.kFactor ?? ELO_K_FACTOR;
  const whiteScore: 1 | 0.5 | 0 =
    params.result === '1-0' ? 1 : params.result === '1/2-1/2' ? 0.5 : 0;
  const blackScore: 1 | 0.5 | 0 =
    params.result === '0-1' ? 1 : params.result === '1/2-1/2' ? 0.5 : 0;

  const rawWhiteDelta = computeEloDelta(params.whiteRating, params.blackRating, whiteScore, k);
  const rawBlackDelta = computeEloDelta(params.blackRating, params.whiteRating, blackScore, k);

  const whiteAfter = Math.max(MIN_RATING, params.whiteRating + rawWhiteDelta);
  const blackAfter = Math.max(MIN_RATING, params.blackRating + rawBlackDelta);

  return {
    whiteBefore: params.whiteRating,
    whiteAfter,
    whiteDelta: whiteAfter - params.whiteRating,
    whiteScore,
    blackBefore: params.blackRating,
    blackAfter,
    blackDelta: blackAfter - params.blackRating,
    blackScore,
    kFactor: k,
    algorithmVersion: ELO_ALGORITHM_VERSION,
  };
}

/**
 * Enforces RATING_SYSTEM.md §2 eligibility: only completed, public, rated, distinct-player matches update Elo.
 */
export function isEligibleForRatedUpdate(params: {
  readonly mode: 'public' | 'private';
  readonly rated: boolean;
  readonly status: 'active' | 'completed' | 'aborted';
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
  readonly whiteId: string;
  readonly blackId: string;
  readonly category?: RatingCategory;
}): boolean {
  return (
    params.mode === 'public' &&
    params.rated === true &&
    params.status === 'completed' &&
    (params.result === '1-0' || params.result === '0-1' || params.result === '1/2-1/2') &&
    params.whiteId !== params.blackId
  );
}

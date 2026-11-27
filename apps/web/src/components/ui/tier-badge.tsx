'use client';

import { Award } from 'lucide-react';
import type { RankingTier } from '@chessmuse/chess-domain';
import { getRankingTier } from '@chessmuse/chess-domain';

const TIER_STYLES: Record<RankingTier, string> = {
  Bronze: 'border-amber-700/40 bg-amber-900/15 text-amber-700 dark:text-amber-400',
  Silver: 'border-slate-400/50 bg-slate-500/15 text-slate-700 dark:text-slate-300',
  Gold: 'border-yellow-500/50 bg-yellow-500/15 text-yellow-700 dark:text-yellow-300',
  Platinum: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  Diamond: 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  Master: 'border-purple-500/50 bg-purple-500/15 text-purple-700 dark:text-purple-300',
  Legend: 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

export function TierBadge({
  rating,
  tier: explicitTier,
  showRating = false,
}: {
  readonly rating: number;
  readonly tier?: string;
  readonly showRating?: boolean;
}) {
  const computed = getRankingTier(rating);
  const tier: RankingTier =
    explicitTier && explicitTier in TIER_STYLES ? (explicitTier as RankingTier) : computed;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TIER_STYLES[tier]}`}
    >
      <Award className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{tier}</span>
      {showRating ? <span className="tabular-nums opacity-85">({rating})</span> : null}
    </span>
  );
}

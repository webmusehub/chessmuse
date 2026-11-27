'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search, Trophy } from 'lucide-react';
import type { LeaderboardResponse, RatingCategory } from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { TierBadge } from '@/components/ui/tier-badge';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const CATEGORIES: readonly { readonly id: RatingCategory; readonly label: string }[] = [
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'rapid', label: 'Rapid' },
];

export default function LeaderboardsPage() {
  const { session } = useAuth();
  const [category, setCategory] = useState<RatingCategory>('blitz');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      category,
      page: String(page),
      limit: '20',
    });
    if (search.trim()) params.set('search', search.trim());
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }

    void fetch(`${API_URL}/api/v1/leaderboards?${params.toString()}`, {
      headers,
      cache: 'no-store',
    })
      .then((res) => (res.ok ? (res.json() as Promise<LeaderboardResponse>) : null))
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setData(null);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category, page, search, session?.access_token]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <AppShell>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Leaderboards</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Real competitive rankings from completed rated matches.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <Button
                key={cat.id}
                variant={category === cat.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setCategory(cat.id);
                  setPage(1);
                }}
              >
                {cat.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full max-w-xs">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 bottom-3 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                label="Search player"
                placeholder="Search handle…"
                value={search}
                onChange={(e) => {
                  setLoading(true);
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>
          </div>
          {data?.myEntry ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--action)]/40 bg-[var(--action)]/10 px-4 py-2 text-sm">
              <span className="font-semibold text-[var(--text)]">
                Your Rank: #{data.myEntry.rank}
              </span>
              <TierBadge rating={data.myEntry.rating} tier={data.myEntry.tier} showRating />
            </div>
          ) : null}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Eligibility: active accounts with at least 1 completed rated match in the selected pool.
          Ties break by player registration order.
        </p>

        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : !data || data.entries.length === 0 ? (
          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="No ranked games recorded yet"
            description="Only players with at least one completed rated match in this pool appear here. No sample or fabricated rankings are shown."
            action={
              <Link
                href="/play/online"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Play Online
              </Link>
            }
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3">Rank</th>
                      <th className="px-4 py-3">Player</th>
                      <th className="px-4 py-3">Tier</th>
                      <th className="px-4 py-3 text-right">Rating</th>
                      <th className="px-4 py-3 text-right">Rated Games</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.entries.map((entry) => (
                      <tr
                        key={entry.handle}
                        className={
                          data.myEntry?.handle === entry.handle ? 'bg-[var(--action)]/10' : ''
                        }
                      >
                        <td className="px-4 py-3 font-semibold tabular-nums">#{entry.rank}</td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/profile/${entry.handle}`}
                            className="flex items-center gap-2.5 hover:underline"
                          >
                            <Avatar name={entry.displayName} size="sm" />
                            <div>
                              <div className="font-medium text-[var(--text)]">
                                {entry.displayName}
                              </div>
                              <div className="text-xs text-[var(--text-muted)]">
                                @{entry.handle}
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <TierBadge rating={entry.rating} tier={entry.tier} />
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {entry.rating}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[var(--text-muted)]">
                          {entry.gamesPlayed}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3">
                  <span className="text-xs text-[var(--text-muted)]">
                    Page {data.page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p + 1);
                      }}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

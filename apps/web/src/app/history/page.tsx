'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download, History, Play, ShieldAlert } from 'lucide-react';
import type { MatchHistoryResponse, RatingCategory } from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { getMatchOutcomeLabel } from '@/lib/match-format';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function HistoryPage() {
  const { user, session, isLoading: authLoading } = useAuth();
  const [resultFilter, setResultFilter] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RatingCategory>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'ranked' | 'casual' | 'private'>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MatchHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session?.access_token) return;
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '15' });
    if (resultFilter !== 'all') params.set('result', resultFilter);
    if (categoryFilter !== 'all') params.set('category', categoryFilter);
    if (modeFilter === 'ranked') {
      params.set('mode', 'public');
      params.set('rated', 'true');
    } else if (modeFilter === 'casual') {
      params.set('mode', 'public');
      params.set('rated', 'false');
    } else if (modeFilter === 'private') {
      params.set('mode', 'private');
    }

    void fetch(`${API_URL}/api/v1/history?${params.toString()}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: 'no-store',
    })
      .then((res) => (res.ok ? (res.json() as Promise<MatchHistoryResponse>) : null))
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
  }, [categoryFilter, modeFilter, page, resultFilter, session?.access_token]);

  const handleDownloadPgn = async (gameId: string) => {
    if (!session?.access_token) return;
    const res = await fetch(`${API_URL}/api/v1/games/${encodeURIComponent(gameId)}/pgn`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) return;
    const body = (await res.json()) as { pgn?: string };
    if (!body.pgn) return;
    const blob = new Blob([body.pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessmuse-${gameId}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <AppShell>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Match History</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Server-verified online and private friend games. Local 1v1 and AI bot games stay
              separate on your device.
            </p>
          </div>
          {user ? (
            <div className="flex flex-wrap gap-2">
              {(['all', 'ranked', 'casual', 'private'] as const).map((m) => (
                <Button
                  key={m}
                  variant={modeFilter === m ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    setModeFilter(m);
                    setPage(1);
                  }}
                >
                  {m === 'all' ? 'All Modes' : m.charAt(0).toUpperCase() + m.slice(1)}
                </Button>
              ))}
              {(['all', 'win', 'loss', 'draw'] as const).map((r) => (
                <Button
                  key={r}
                  variant={resultFilter === r ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    setResultFilter(r);
                    setPage(1);
                  }}
                >
                  {r === 'all' ? 'All Results' : r.toUpperCase()}
                </Button>
              ))}
              {(['all', 'bullet', 'blitz', 'rapid'] as const).map((c) => (
                <Button
                  key={c}
                  variant={categoryFilter === c ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    setCategoryFilter(c);
                    setPage(1);
                  }}
                >
                  {c === 'all' ? 'All Speeds' : c.toUpperCase()}
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        {!authLoading && !user ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Sign in to view your match history"
            description="Your completed online and private friend games are saved securely to your account."
            action={
              <Link
                href="/login?next=/history"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Sign In
              </Link>
            }
          />
        ) : loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" aria-hidden="true" />}
            title="No completed matches found"
            description="Finish an online or private friend game and it will appear here with replay and PGN export."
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
              <div className="divide-y divide-[var(--border)]">
                {data.items.map((item) => {
                  const outcome = getMatchOutcomeLabel(item);
                  return (
                    <div
                      key={item.gameId}
                      className="flex flex-wrap items-center justify-between gap-4 p-4"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={outcome.tone}>{outcome.label}</Badge>
                          <span className="font-semibold text-[var(--text)]">
                            {item.playerColor
                              ? `vs @${outcome.opponentHandle}`
                              : outcome.opponentHandle}
                          </span>
                          <span className="text-xs capitalize text-[var(--text-muted)]">
                            {item.category} · {item.mode} · {item.rated ? 'Rated' : 'Unrated'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {item.playerColor === 'w' ? 'White' : 'Black'} ·{' '}
                          {Math.round(item.baseMs / 60_000)}+{Math.round(item.incrementMs / 1000)} ·{' '}
                          {item.result} · {item.termination ?? 'Completed'} · {item.moveCount} moves
                          {item.ratingDelta !== null
                            ? ` · Rating ${item.ratingDelta >= 0 ? `+${item.ratingDelta}` : item.ratingDelta}`
                            : ''}
                          {item.endedAt ? ` · ${new Date(item.endedAt).toLocaleDateString()}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleDownloadPgn(item.gameId)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>PGN</span>
                        </Button>
                        <Link
                          href={`/games/${item.gameId}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--control-border)] px-3 py-1.5 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Replay</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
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

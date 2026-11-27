'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Check,
  Download,
  FlipVertical2,
  ShieldAlert,
} from 'lucide-react';
import type { GameSnapshot } from '@chessmuse/contracts';
import { getCapturedPieces } from '@chessmuse/chess-domain';
import { Chess } from 'chess.js';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { ChessBoardView } from '@/components/chess/chess-board';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ReportDialog } from '@/components/moderation/report-dialog';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function GameReplayPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = use(params);
  const { session, onboardingProfile } = useAuth();

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [plyIndex, setPlyIndex] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [copiedPgn, setCopiedPgn] = useState(false);

  useEffect(() => {
    let active = true;
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    void fetch(`${API_URL}/api/v1/games/${encodeURIComponent(id)}/replay`, {
      headers,
      cache: 'no-store',
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ snapshot: GameSnapshot }>) : null))
      .then((data) => {
        if (!active) return;
        setSnapshot(data?.snapshot ?? null);
        setPlyIndex(data?.snapshot.moves.length ?? 0);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSnapshot(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, session?.access_token]);

  const totalPlies = snapshot?.moves.length ?? 0;

  const goFirst = useCallback(() => setPlyIndex(0), []);
  const goPrev = useCallback(() => setPlyIndex((p) => Math.max(0, p - 1)), []);
  const goNext = useCallback(() => setPlyIndex((p) => Math.min(totalPlies, p + 1)), [totalPlies]);
  const goLast = useCallback(() => setPlyIndex(totalPlies), [totalPlies]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'Home') goFirst();
      else if (e.key === 'End') goLast();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goFirst, goLast, goNext, goPrev]);

  const uciSlice = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.moves.slice(0, plyIndex).map((m) => m.uci);
  }, [plyIndex, snapshot]);

  const lastMove = useMemo(() => {
    if (!snapshot || plyIndex === 0) return null;
    const uci = snapshot.moves[plyIndex - 1]?.uci;
    if (!uci || uci.length < 4) return null;
    return {
      from: uci.slice(
        0,
        2,
      ) as `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'}${'1' | '2' | '3' | '4' | '5' | '6' | '7' | '8'}`,
      to: uci.slice(
        2,
        4,
      ) as `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'}${'1' | '2' | '3' | '4' | '5' | '6' | '7' | '8'}`,
    };
  }, [plyIndex, snapshot]);

  const captured = useMemo(
    () =>
      snapshot ? getCapturedPieces(uciSlice, snapshot.initialFen) : { byWhite: [], byBlack: [] },
    [snapshot, uciSlice],
  );

  const buildPgnString = useCallback(() => {
    if (!snapshot) return '';
    const chess = new Chess(snapshot.initialFen);
    for (const m of snapshot.moves) {
      chess.move(m.san);
    }
    const headers = [
      `[Event "ChessMuse ${snapshot.mode === 'private' ? 'Private' : 'Online'} Match"]`,
      `[White "${snapshot.white.handle}"]`,
      `[Black "${snapshot.black.handle}"]`,
      `[Result "${snapshot.result ?? '*'}"]`,
    ].join('\n');
    return `${headers}\n\n${chess.pgn()}`;
  }, [snapshot]);

  const handleCopyPgn = async () => {
    const pgn = buildPgnString();
    if (!pgn) return;
    await navigator.clipboard.writeText(pgn);
    setCopiedPgn(true);
    setTimeout(() => setCopiedPgn(false), 2000);
  };

  const handleDownloadPgn = () => {
    const pgn = buildPgnString();
    if (!pgn || !snapshot) return;
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessmuse-${snapshot.gameId}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        {loading ? (
          <Skeleton className="h-96 w-full" />
        ) : !snapshot ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Replay unavailable"
            description="This game does not exist or is a private match restricted to its participants."
            action={
              <Link
                href="/history"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Back to History
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-xl font-bold text-[var(--text)] sm:text-2xl">
                    @{snapshot.white.handle} vs @{snapshot.black.handle}
                  </h1>
                  <p className="text-xs capitalize text-[var(--text-muted)]">
                    {snapshot.category} ({Math.round(snapshot.baseMs / 60_000)}+
                    {Math.round(snapshot.incrementMs / 1000)}) · {snapshot.mode} ·{' '}
                    {snapshot.rated ? 'Rated' : 'Unrated'} · {snapshot.result ?? '*'} (
                    {snapshot.termination ?? snapshot.status})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                  >
                    <FlipVertical2 className="h-4 w-4" aria-hidden="true" />
                    <span>Flip</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void handleCopyPgn()}>
                    {copiedPgn ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>PGN Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Copy PGN</span>
                      </>
                    )}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleDownloadPgn}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download PGN</span>
                  </Button>
                  {snapshot &&
                  onboardingProfile?.handle &&
                  (snapshot.white.handle === onboardingProfile.handle ||
                    snapshot.black.handle === onboardingProfile.handle) ? (
                    <ReportDialog
                      targetHandle={
                        snapshot.white.handle === onboardingProfile.handle
                          ? snapshot.black.handle
                          : snapshot.white.handle
                      }
                      gameId={snapshot.gameId}
                      triggerLabel="Report"
                    />
                  ) : null}
                </div>
              </div>

              <div className="mx-auto w-full max-w-[540px]">
                <ChessBoardView
                  uciHistory={uciSlice}
                  initialFen={snapshot.initialFen}
                  orientation={orientation}
                  disabled
                  lastMove={lastMove}
                  onAttemptMove={() => false}
                  boardId="replay-board"
                />
              </div>

              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="First position"
                  onClick={goFirst}
                  disabled={plyIndex === 0}
                >
                  <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Previous move"
                  onClick={goPrev}
                  disabled={plyIndex === 0}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <span className="min-w-[80px] text-center text-xs tabular-nums text-[var(--text-muted)]">
                  Ply {plyIndex} / {totalPlies}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Next move"
                  onClick={goNext}
                  disabled={plyIndex >= totalPlies}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Final position"
                  onClick={goLast}
                  disabled={plyIndex >= totalPlies}
                >
                  <ChevronsRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-5">
              <Card>
                <CardHeader>
                  <CardTitle>Captured Pieces</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-xs text-[var(--text-muted)]">
                  <div>
                    <span className="font-medium text-[var(--text)]">White captured: </span>
                    {captured.byWhite.length > 0 ? captured.byWhite.join(' ') : 'None'}
                  </div>
                  <div>
                    <span className="font-medium text-[var(--text)]">Black captured: </span>
                    {captured.byBlack.length > 0 ? captured.byBlack.join(' ') : 'None'}
                  </div>
                </CardContent>
              </Card>

              {snapshot.ratingChanges ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Rating Changes</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span>@{snapshot.white.handle} (White)</span>
                      <Badge tone={snapshot.ratingChanges.whiteDelta >= 0 ? 'success' : 'danger'}>
                        {snapshot.ratingChanges.whiteAfter} (
                        {snapshot.ratingChanges.whiteDelta >= 0
                          ? `+${snapshot.ratingChanges.whiteDelta}`
                          : snapshot.ratingChanges.whiteDelta}
                        )
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>@{snapshot.black.handle} (Black)</span>
                      <Badge tone={snapshot.ratingChanges.blackDelta >= 0 ? 'success' : 'danger'}>
                        {snapshot.ratingChanges.blackAfter} (
                        {snapshot.ratingChanges.blackDelta >= 0
                          ? `+${snapshot.ratingChanges.blackDelta}`
                          : snapshot.ratingChanges.blackDelta}
                        )
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <CardTitle>Moves ({totalPlies} plies)</CardTitle>
                </CardHeader>
                <CardContent>
                  {snapshot.moves.length === 0 ? (
                    <p className="text-sm text-[var(--text-muted)]">No moves played.</p>
                  ) : (
                    <div className="grid max-h-[360px] grid-cols-2 gap-1 overflow-y-auto text-sm">
                      {snapshot.moves.map((m, idx) => (
                        <button
                          key={m.ply}
                          type="button"
                          onClick={() => setPlyIndex(idx + 1)}
                          className={`rounded px-2 py-1 text-left font-mono transition-colors ${
                            plyIndex === idx + 1
                              ? 'bg-[var(--action)] text-[var(--on-action)]'
                              : 'hover:bg-[var(--surface-raised)]'
                          }`}
                        >
                          {idx % 2 === 0
                            ? `${Math.floor(idx / 2) + 1}. `
                            : `${Math.floor(idx / 2) + 1}... `}
                          {m.san}
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

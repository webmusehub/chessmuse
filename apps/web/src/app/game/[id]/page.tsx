'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Download, Flag, Handshake, Wifi, WifiOff, Loader2 } from 'lucide-react';
import type { CommandAck, GameSnapshot, PromotionPiece, Square } from '@chessmuse/contracts';
import {
  buildPgn,
  getCapturedPieces,
  getDrawClaimEligibility,
  type RecordedMove,
} from '@chessmuse/chess-domain';
import { useAuth } from '@/lib/auth';
import { getAuthenticatedSocket } from '@/lib/socket';
import { usePreferences } from '@/lib/preferences';
import { playChessSound } from '@/lib/sound';
import { AppShell } from '@/components/layout/app-shell';
import { ChessBoardView } from '@/components/chess/chess-board';
import { PlayerStrip } from '@/components/chess/player-strip';
import { MoveHistoryPanel } from '@/components/chess/move-history';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000000';
}

export default function LiveOnlineGamePage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id: gameId } = use(params);
  const router = useRouter();
  const { session, user, isLoading } = useAuth();
  const { preferences } = usePreferences();
  const { pushToast } = useToast();

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [snapshotReceivedAtMono, setSnapshotReceivedAtMono] = useState<number>(0);
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'reconnecting'>(
    'connecting',
  );
  const [pendingMove, setPendingMove] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => performance.now());
  const [rematchStatus, setRematchStatus] = useState<'idle' | 'pending' | 'accepted'>('idle');
  const [authError, setAuthError] = useState<string | null>(null);

  const applySnapshot = useCallback(
    (next: GameSnapshot) => {
      setSnapshot((prev) => {
        if (prev && next.version < prev.version) return prev;
        if (prev && next.ply > prev.ply) {
          playChessSound(next.status !== 'active' ? 'gameOver' : 'move', preferences.soundEnabled);
        }
        return next;
      });
      setSnapshotReceivedAtMono(performance.now());
    },
    [preferences.soundEnabled],
  );

  useEffect(() => {
    if (!session?.access_token) return;
    const socket = getAuthenticatedSocket(session.access_token);

    const requestResume = () => {
      socket.emit('game:resume', { gameId }, (ack: CommandAck) => {
        if (ack.ok && ack.snapshot) {
          applySnapshot(ack.snapshot);
          setConnStatus('connected');
          setAuthError(null);
        } else if (!ack.ok) {
          setAuthError(ack.message);
        }
      });
    };

    const onConnect = () => {
      requestResume();
    };
    const onDisconnect = () => {
      setConnStatus('reconnecting');
    };
    const onSnapshot = (next: GameSnapshot) => {
      if (next.gameId !== gameId) return;
      setSnapshot((prev) => {
        if (prev && next.version > prev.version + 1) {
          requestResume();
          return prev;
        }
        return next;
      });
      applySnapshot(next);
    };
    const onMatched = (ev: { gameId: string }) => {
      if (ev.gameId !== gameId) {
        router.push(`/game/${ev.gameId}`);
      }
    };
    const onRematch = (ev: { gameId: string; status: 'pending' | 'accepted' }) => {
      if (ev.gameId === gameId) {
        setRematchStatus(ev.status);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('game:snapshot', onSnapshot);
    socket.on('game:matched', onMatched);
    socket.on('game:rematch_status', onRematch);

    if (socket.connected) {
      requestResume();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('game:snapshot', onSnapshot);
      socket.off('game:matched', onMatched);
      socket.off('game:rematch_status', onRematch);
    };
  }, [applySnapshot, gameId, router, session?.access_token]);

  // Display-only clock interpolation from server anchor
  useEffect(() => {
    if (!snapshot || snapshot.status !== 'active') return;
    const id = window.setInterval(() => setNowTick(performance.now()), 100);
    return () => window.clearInterval(id);
  }, [snapshot]);

  const myPlayerId = useMemo(() => {
    if (!snapshot || !user) return null;
    if (snapshot.white.id === snapshot.white.id && snapshot.white.handle) {
      // Server snapshot uses profile UUID; match by email/handle fallback if needed
    }
    return user.id;
  }, [snapshot, user]);

  const playerColor: 'w' | 'b' = useMemo(() => {
    if (!snapshot || !user) return 'w';
    const handleMeta = (user.user_metadata as Record<string, unknown> | undefined)?.handle;
    if (typeof handleMeta === 'string') {
      if (snapshot.black.handle === handleMeta) return 'b';
      if (snapshot.white.handle === handleMeta) return 'w';
    }
    return myPlayerId === snapshot.black.id ? 'b' : 'w';
  }, [myPlayerId, snapshot, user]);

  const { displayWhiteMs, displayBlackMs } = useMemo(() => {
    if (!snapshot) return { displayWhiteMs: 0, displayBlackMs: 0 };
    if (snapshot.status !== 'active' || !snapshot.activeColor) {
      return { displayWhiteMs: snapshot.whiteMs, displayBlackMs: snapshot.blackMs };
    }
    const anchorOffset =
      snapshot.clockAnchorMs && snapshot.clockAnchorMs > snapshot.serverTimeMs
        ? snapshot.clockAnchorMs - snapshot.serverTimeMs
        : 0;
    const elapsedSinceSnap = Math.max(
      0,
      Math.round(nowTick - snapshotReceivedAtMono - anchorOffset),
    );
    return {
      displayWhiteMs:
        snapshot.activeColor === 'w'
          ? Math.max(0, snapshot.whiteMs - elapsedSinceSnap)
          : snapshot.whiteMs,
      displayBlackMs:
        snapshot.activeColor === 'b'
          ? Math.max(0, snapshot.blackMs - elapsedSinceSnap)
          : snapshot.blackMs,
    };
  }, [nowTick, snapshot, snapshotReceivedAtMono]);

  const uciHistory = useMemo(() => (snapshot ? snapshot.moves.map((m) => m.uci) : []), [snapshot]);

  const recordedMoves: RecordedMove[] = useMemo(
    () =>
      snapshot
        ? snapshot.moves.map((m) => ({
            ply: m.ply,
            uci: m.uci,
            san: m.san,
            fenAfter: m.fenAfter,
            color: m.ply % 2 === 1 ? 'w' : 'b',
          }))
        : [],
    [snapshot],
  );

  const captured = useMemo(() => getCapturedPieces(uciHistory), [uciHistory]);
  const drawEligibility = useMemo(() => getDrawClaimEligibility(uciHistory), [uciHistory]);

  const accessToken = session?.access_token;

  const handleMoveAttempt = useCallback(
    (move: { from: Square; to: Square; promotion?: PromotionPiece }): boolean => {
      if (!snapshot || !accessToken || connStatus !== 'connected' || pendingMove) {
        return false;
      }
      if (snapshot.status !== 'active' || snapshot.activeColor !== playerColor) {
        return false;
      }

      setPendingMove(true);
      const socket = getAuthenticatedSocket(accessToken);
      socket.emit(
        'game:move',
        {
          gameId,
          commandId: makeUuid(),
          expectedVersion: snapshot.version,
          from: move.from,
          to: move.to,
          promotion: move.promotion ?? null,
        },
        (ack: CommandAck) => {
          setPendingMove(false);
          if (ack.ok && ack.snapshot) {
            applySnapshot(ack.snapshot);
          } else if (!ack.ok) {
            if (ack.snapshot) applySnapshot(ack.snapshot);
            pushToast(ack.message, 'error');
          }
        },
      );
      return true;
    },
    [applySnapshot, accessToken, connStatus, gameId, pendingMove, playerColor, pushToast, snapshot],
  );

  if (!isLoading && !user) {
    return (
      <AppShell suppressBottomNav>
        <EmptyState
          title="Sign in required"
          description="Only authenticated match participants can view live online games."
          action={
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
            >
              Sign in
            </Link>
          }
        />
      </AppShell>
    );
  }

  if (authError) {
    return (
      <AppShell suppressBottomNav>
        <EmptyState
          title="Access Denied"
          description={authError}
          action={
            <Link
              href="/play/online"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
            >
              Back to Online Lobby
            </Link>
          }
        />
      </AppShell>
    );
  }

  if (!snapshot) {
    return (
      <AppShell suppressBottomNav>
        <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" aria-hidden="true" />
          <span>Synchronizing authoritative game state...</span>
        </div>
      </AppShell>
    );
  }

  const topColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = playerColor;
  const lastUci = uciHistory[uciHistory.length - 1];
  const lastMoveCoords = lastUci
    ? { from: lastUci.slice(0, 2) as Square, to: lastUci.slice(2, 4) as Square }
    : null;

  const pgnText = buildPgn(uciHistory, {
    event: 'ChessMuse Online Casual',
    white: snapshot.white.handle,
    black: snapshot.black.handle,
    result: snapshot.result ?? '*',
    timeControl: `${snapshot.baseMs / 1000}+${snapshot.incrementMs / 1000}`,
  });

  return (
    <AppShell suppressBottomNav>
      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-12 xl:items-start xl:gap-6">
        <div className="flex flex-col items-center gap-3 xl:col-span-8">
          <div className="flex w-full max-w-[720px] items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
            <span className="flex items-center gap-2">
              {connStatus === 'connected' ? (
                <Wifi className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
              )}
              <span>
                {connStatus === 'connected'
                  ? 'Connected · Server Authoritative'
                  : 'Reconnecting... (clock continues)'}
              </span>
            </span>
            <Badge tone="neutral">v{snapshot.version}</Badge>
          </div>

          <div className="w-full max-w-[720px]">
            <PlayerStrip
              name={topColor === 'w' ? snapshot.white.displayName : snapshot.black.displayName}
              color={topColor}
              isActive={snapshot.status === 'active' && snapshot.activeColor === topColor}
              remainingMs={topColor === 'w' ? displayWhiteMs : displayBlackMs}
              isUntimed={false}
              capturedPieces={topColor === 'w' ? captured.byWhite : captured.byBlack}
              materialAdvantage={
                topColor === 'w'
                  ? Math.max(0, captured.materialBalance)
                  : Math.max(0, -captured.materialBalance)
              }
            />
          </div>

          <ChessBoardView
            boardId={`online-${snapshot.gameId}`}
            uciHistory={uciHistory}
            orientation={playerColor === 'w' ? 'white' : 'black'}
            disabled={
              snapshot.status !== 'active' ||
              connStatus !== 'connected' ||
              pendingMove ||
              snapshot.activeColor !== playerColor
            }
            lastMove={lastMoveCoords}
            onAttemptMove={handleMoveAttempt}
          />

          <div className="w-full max-w-[720px]">
            <PlayerStrip
              name={bottomColor === 'w' ? snapshot.white.displayName : snapshot.black.displayName}
              color={bottomColor}
              isActive={snapshot.status === 'active' && snapshot.activeColor === bottomColor}
              remainingMs={bottomColor === 'w' ? displayWhiteMs : displayBlackMs}
              isUntimed={false}
              capturedPieces={bottomColor === 'w' ? captured.byWhite : captured.byBlack}
              materialAdvantage={
                bottomColor === 'w'
                  ? Math.max(0, captured.materialBalance)
                  : Math.max(0, -captured.materialBalance)
              }
            />
          </div>
        </div>

        <div className="flex flex-col gap-4 xl:col-span-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">
                  {snapshot.status === 'active'
                    ? snapshot.activeColor === playerColor
                      ? 'Your turn'
                      : 'Opponent turn'
                    : `Game Over · ${snapshot.result ?? '*'}`}
                </CardTitle>
                <Badge tone="neutral">{snapshot.rated ? 'Rated' : 'Casual'}</Badge>
              </div>
              <CardDescription>
                {snapshot.status === 'active'
                  ? `${snapshot.category} · ${snapshot.baseMs / 60000}+${snapshot.incrementMs / 1000}`
                  : (snapshot.termination ?? 'Finished')}
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col gap-3">
              {snapshot.status === 'active' &&
              snapshot.pendingDrawBy &&
              snapshot.pendingDrawBy !== myPlayerId ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs">
                  <p className="font-semibold text-[var(--text)]">Opponent offered a draw.</p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (!session?.access_token) return;
                        getAuthenticatedSocket(session.access_token).emit(
                          'game:draw_response',
                          {
                            gameId,
                            commandId: makeUuid(),
                            expectedVersion: snapshot.version,
                            accept: true,
                          },
                          () => {},
                        );
                      }}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!session?.access_token) return;
                        getAuthenticatedSocket(session.access_token).emit(
                          'game:draw_response',
                          {
                            gameId,
                            commandId: makeUuid(),
                            expectedVersion: snapshot.version,
                            accept: false,
                          },
                          () => {},
                        );
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              ) : null}

              {drawEligibility.canClaim &&
              snapshot.status === 'active' &&
              snapshot.activeColor === playerColor ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (!session?.access_token) return;
                    getAuthenticatedSocket(session.access_token).emit(
                      'game:draw_claim',
                      {
                        gameId,
                        commandId: makeUuid(),
                        expectedVersion: snapshot.version,
                      },
                      (ack: CommandAck) => {
                        if (!ack.ok) pushToast(ack.message, 'error');
                      },
                    );
                  }}
                >
                  Claim Draw
                </Button>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={snapshot.status !== 'active' || snapshot.ply < 2}
                  leftIcon={<Handshake className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    if (!session?.access_token) return;
                    getAuthenticatedSocket(session.access_token).emit(
                      'game:draw_offer',
                      { gameId, commandId: makeUuid(), expectedVersion: snapshot.version },
                      (ack: CommandAck) => {
                        if (ack.ok) pushToast('Draw offer sent.', 'info');
                        else pushToast(ack.message, 'error');
                      },
                    );
                  }}
                >
                  Offer Draw
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={snapshot.status !== 'active'}
                  leftIcon={<Flag className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setConfirmResign(true)}
                >
                  Resign
                </Button>
              </div>

              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(pgnText);
                      pushToast('PGN copied.', 'success');
                    } catch {
                      pushToast('Failed to copy PGN.', 'error');
                    }
                  }}
                >
                  Copy PGN
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `chessmuse-${snapshot.gameId.slice(0, 8)}.pgn`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Export PGN
                </Button>
              </div>
            </CardContent>
          </Card>

          <MoveHistoryPanel moves={recordedMoves} collapsibleOnMobile />
        </div>
      </div>

      <Dialog
        open={confirmResign}
        onClose={() => setConfirmResign(false)}
        title="Confirm Resignation"
        description="Resigning immediately ends this online match."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmResign(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmResign(false);
                if (!session?.access_token) return;
                getAuthenticatedSocket(session.access_token).emit(
                  'game:resign',
                  { gameId, commandId: makeUuid(), expectedVersion: snapshot.version },
                  (ack: CommandAck) => {
                    if (!ack.ok) pushToast(ack.message, 'error');
                  },
                );
              }}
            >
              Resign
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">This action cannot be undone.</p>
      </Dialog>

      <Dialog
        open={!resultDismissed && snapshot.status !== 'active'}
        onClose={() => setResultDismissed(true)}
        title={`Game Over · ${snapshot.result ?? '*'}`}
        description={snapshot.termination ?? 'Match ended'}
        footer={
          <>
            <Link
              href="/play/online"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
            >
              Back to Lobby
            </Link>
            <Button
              disabled={rematchStatus === 'pending'}
              onClick={() => {
                if (!session?.access_token) return;
                getAuthenticatedSocket(session.access_token).emit(
                  'game:rematch',
                  { gameId },
                  (ack: CommandAck) => {
                    if (ack.ok && !ack.snapshot) setRematchStatus('pending');
                  },
                );
              }}
            >
              {rematchStatus === 'pending' ? 'Rematch Requested...' : 'Request Rematch'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">
          Casual online match — no rating changes applied.
        </p>
      </Dialog>
    </AppShell>
  );
}

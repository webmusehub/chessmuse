'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Clock, Cpu, Loader2, ShieldAlert, Swords, Users, Wifi, WifiOff } from 'lucide-react';
import {
  TIME_CONTROL_PRESETS,
  type CommandAck,
  type MatchReservationEvent,
  type QueueConfigResponse,
  type QueueStatusEvent,
  type TimeControlPresetId,
} from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { getAuthenticatedSocket } from '@/lib/socket';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge, StatusIndicator } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function OnlinePlayPage() {
  const router = useRouter();
  const { user, session, isConfigured, isLoading } = useAuth();

  const [queueConfig, setQueueConfig] = useState<QueueConfigResponse | null>(null);
  const [serverReachable, setServerReachable] = useState<'checking' | 'online' | 'offline'>(
    'checking',
  );
  const [selectedPreset, setSelectedPreset] = useState<TimeControlPresetId>('rapid_10_0');
  const [queueState, setQueueState] = useState<QueueStatusEvent>({ state: 'idle' });
  const [reservation, setReservation] = useState<MatchReservationEvent | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchConfig = useCallback(async () => {
    setServerReachable('checking');
    try {
      const res = await fetch(`${API_URL}/api/v1/queue/config`, { cache: 'no-store' });
      if (!res.ok) throw new Error('BAD_STATUS');
      const data = (await res.json()) as QueueConfigResponse;
      setQueueConfig(data);
      if (data.enabledPresets.length > 0 && !data.enabledPresets.includes(selectedPreset)) {
        setSelectedPreset(data.enabledPresets[0]!);
      }
      setServerReachable('online');
    } catch {
      setServerReachable('offline');
    }
  }, [selectedPreset]);

  useEffect(() => {
    let active = true;
    void fetch(`${API_URL}/api/v1/queue/config`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('BAD_STATUS');
        return (await res.json()) as QueueConfigResponse;
      })
      .then((data) => {
        if (!active) return;
        setQueueConfig(data);
        setServerReachable('online');
      })
      .catch(() => {
        if (!active) return;
        setServerReachable('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session?.access_token) return;
    const socket = getAuthenticatedSocket(session.access_token);

    const onQueueStatus = (ev: QueueStatusEvent) => {
      setQueueState(ev);
      if (ev.state !== 'reserved') {
        setReservation(null);
      }
    };
    const onReservation = (ev: MatchReservationEvent) => {
      setReservation(ev);
    };
    const onMatched = (ev: { gameId: string }) => {
      setReservation(null);
      router.push(`/game/${ev.gameId}`);
    };

    socket.on('queue:status', onQueueStatus);
    socket.on('match:reservation', onReservation);
    socket.on('game:matched', onMatched);

    return () => {
      socket.off('queue:status', onQueueStatus);
      socket.off('match:reservation', onReservation);
      socket.off('game:matched', onMatched);
    };
  }, [router, session?.access_token]);

  useEffect(() => {
    if (queueState.state !== 'queued' || !queueState.joinedAtMs) {
      return;
    }
    const start = queueState.joinedAtMs;
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    }, 500);
    return () => window.clearInterval(id);
  }, [queueState]);

  const displayedElapsedSec = queueState.state === 'queued' ? elapsedSec : 0;

  const handleJoinQueue = () => {
    if (!session?.access_token) return;
    setActionError(null);
    const socket = getAuthenticatedSocket(session.access_token);
    socket.emit('queue:join', { presetId: selectedPreset, rated: false }, (ack: CommandAck) => {
      if (!ack.ok) {
        setActionError(ack.message);
      }
    });
  };

  const handleCancelQueue = () => {
    if (!session?.access_token) return;
    const socket = getAuthenticatedSocket(session.access_token);
    socket.emit('queue:cancel', {}, () => {
      setQueueState({ state: 'idle' });
      setReservation(null);
    });
  };

  const handleConfirmReady = (ready: boolean) => {
    if (!session?.access_token || !reservation) return;
    const socket = getAuthenticatedSocket(session.access_token);
    socket.emit(
      'match:ready',
      { reservationId: reservation.reservationId, ready },
      (ack: CommandAck) => {
        if (!ack.ok) {
          setActionError(ack.message);
          setReservation(null);
        }
      },
    );
  };

  const presets = Object.values(TIME_CONTROL_PRESETS);

  return (
    <AppShell>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
                Online Matchmaking
              </h1>
              <Badge tone="primary">Casual · Real Players</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Server-authoritative 1v1 human matches with monotonic clocks. No bots are ever
              injected into human queues.
            </p>
          </div>
          <StatusIndicator
            status={
              serverReachable === 'online'
                ? 'ready'
                : serverReachable === 'checking'
                  ? 'pending'
                  : 'offline'
            }
            label={
              serverReachable === 'online'
                ? 'Game Server Ready'
                : serverReachable === 'checking'
                  ? 'Connecting...'
                  : 'Server Offline'
            }
          />
        </header>

        {serverReachable === 'offline' ? (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-[var(--danger)]">
                <WifiOff className="h-5 w-5" aria-hidden="true" />
                <CardTitle>Game Server Unavailable</CardTitle>
              </div>
              <CardDescription>
                Could not reach <code>{API_URL}</code>. Start <code>npm run dev:server</code>{' '}
                locally or play offline modes below.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => void fetchConfig()}>
                Retry Connection
              </Button>
              <Link
                href="/play/local"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Play Local 1v1</span>
              </Link>
              <Link
                href="/play/bot"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
              >
                <Cpu className="h-4 w-4" aria-hidden="true" />
                <span>Play AI Bot</span>
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {!isLoading && !user ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Sign in required for Online Matchmaking"
            description={
              isConfigured
                ? 'Online 1v1 matchmaking requires an authenticated player account.'
                : 'Configure Supabase Auth in apps/web/.env.local and apps/server/.env to sign in for online matches.'
            }
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-5 py-2 text-sm font-medium text-[var(--on-action)]"
                >
                  Sign in
                </Link>
                <Link
                  href="/play/bot"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
                >
                  Play vs AI Instead
                </Link>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Select Time Control</CardTitle>
                <CardDescription>
                  Ranked matchmaking is disabled until Gate G4 persistent ratings and Gate G5
                  moderation are verified.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {presets.map((preset) => {
                    const enabled = queueConfig?.enabledPresets.includes(preset.id) ?? false;
                    const active = selectedPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!enabled || queueState.state === 'queued'}
                        onClick={() => setSelectedPreset(preset.id)}
                        className={`flex flex-col items-start gap-1 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          active
                            ? 'border-[var(--primary)] bg-[var(--surface-raised)]'
                            : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold capitalize text-[var(--primary)]">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {preset.category}
                        </span>
                        <span className="tabular-nums text-xl font-bold text-[var(--text)]">
                          {preset.label}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {enabled ? 'Casual queue open' : 'Disabled in pool'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {actionError ? (
                  <p role="alert" className="text-xs text-[var(--danger)]">
                    {actionError}
                  </p>
                ) : null}

                {queueState.state === 'queued' ? (
                  <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--primary)]/40 bg-[var(--action)]/15 p-4">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                        <Loader2
                          className="h-4 w-4 animate-spin text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        Searching for human opponent...
                      </span>
                      <span className="tabular-nums text-sm font-mono text-[var(--primary)]">
                        {displayedElapsedSec}s
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {queueState.reason ?? 'Waiting in casual queue. Cancel anytime.'}
                    </p>
                    <Button variant="outline" size="sm" onClick={handleCancelQueue}>
                      Cancel Search
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="lg"
                    disabled={serverReachable !== 'online' || !session?.access_token}
                    leftIcon={<Swords className="h-4 w-4" aria-hidden="true" />}
                    onClick={handleJoinQueue}
                  >
                    Find Casual Match ({TIME_CONTROL_PRESETS[selectedPreset].label})
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Queue Rules &amp; Capacity</CardTitle>
                <CardDescription>Zero-budget single-server guarantees</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2.5 text-xs text-[var(--text-muted)]">
                <p className="flex items-center gap-2 text-[var(--text)]">
                  <Wifi className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                  <span>
                    Active games on server:{' '}
                    <strong className="tabular-nums">
                      {queueConfig
                        ? `${queueConfig.activeGamesCount} / ${queueConfig.maxActiveGames}`
                        : '—'}
                    </strong>
                  </span>
                </p>
                <p>• 15-second readiness confirmation before match creation.</p>
                <p>• Clocks are server-monotonic and do not pause on disconnect.</p>
                <p>• Casual matches never modify Elo ratings.</p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* 15s Readiness Confirmation Modal */}
      <Dialog
        open={reservation !== null}
        onClose={() => handleConfirmReady(false)}
        title="Opponent Found!"
        description={
          reservation
            ? `Match vs @${reservation.opponentHandle} (${reservation.yourColor === 'w' ? 'White' : 'Black'}). Confirm within 15 seconds.`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => handleConfirmReady(false)}>
              Decline
            </Button>
            <Button onClick={() => handleConfirmReady(true)}>I&apos;m Ready</Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">
          Game starts 3 seconds after both players confirm readiness.
        </p>
      </Dialog>
    </AppShell>
  );
}

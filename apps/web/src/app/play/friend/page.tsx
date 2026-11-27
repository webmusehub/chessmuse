'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Copy, Link2, Loader2, ShieldAlert, UserPlus, XCircle } from 'lucide-react';
import {
  TIME_CONTROL_PRESETS,
  type ColorPreference,
  type InvitationMetadata,
  type TimeControlPresetId,
} from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { getAuthenticatedSocket } from '@/lib/socket';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const COLOR_OPTIONS: readonly { readonly id: ColorPreference; readonly label: string }[] = [
  { id: 'random', label: 'Random Colour' },
  { id: 'white', label: 'Play White' },
  { id: 'black', label: 'Play Black' },
];

export default function FriendPlayPage() {
  const router = useRouter();
  const { user, session, isLoading } = useAuth();

  const [selectedPreset, setSelectedPreset] = useState<TimeControlPresetId>('rapid_10_0');
  const [colorPreference, setColorPreference] = useState<ColorPreference>('random');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeInvite, setActiveInvite] = useState<{
    invitation: InvitationMetadata;
    token: string;
    invitePath: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    if (!session?.access_token || !activeInvite) return;
    const socket = getAuthenticatedSocket(session.access_token);
    socket.emit('invite:watch', { invitationId: activeInvite.invitation.invitationId });

    const onRedeemed = (payload: { invitationId: string; gameId: string }) => {
      if (payload.invitationId === activeInvite.invitation.invitationId) {
        router.push(`/game/${payload.gameId}`);
      }
    };
    const onRevoked = (payload: { invitationId: string }) => {
      if (payload.invitationId === activeInvite.invitation.invitationId) {
        setActiveInvite(null);
      }
    };

    socket.on('invite:redeemed', onRedeemed);
    socket.on('invite:revoked', onRevoked);
    return () => {
      socket.off('invite:redeemed', onRedeemed);
      socket.off('invite:revoked', onRevoked);
    };
  }, [activeInvite, router, session?.access_token]);

  const handleCreateRoom = async () => {
    if (!session?.access_token) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ presetId: selectedPreset, colorPreference }),
      });
      const body = (await res.json()) as {
        invitation?: InvitationMetadata;
        token?: string;
        invitePath?: string;
        error?: { message: string };
      };
      if (!res.ok || !body.invitation || !body.token || !body.invitePath) {
        setError(body.error?.message || 'Unable to create private room.');
        return;
      }
      setActiveInvite({
        invitation: body.invitation,
        token: body.token,
        invitePath: body.invitePath,
      });
    } catch {
      setError('Backend server is unreachable. Please ensure the server is running.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async () => {
    if (!session?.access_token || !activeInvite) return;
    await fetch(`${API_URL}/api/v1/invitations/${activeInvite.invitation.invitationId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    setActiveInvite(null);
  };

  const handleCopy = async () => {
    if (!activeInvite || typeof window === 'undefined') return;
    const url = `${window.location.origin}${activeInvite.invitePath}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleJoinByCode = () => {
    const trimmed = joinCode.trim();
    if (!trimmed) return;
    const match = trimmed.match(/\/invite\/([A-Za-z0-9_-]+)/);
    const token = match ? match[1] : trimmed;
    if (token) {
      router.push(`/invite/${token}`);
    }
  };

  const presets = Object.values(TIME_CONTROL_PRESETS);

  return (
    <AppShell>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
              Play with a Friend
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Create a private unrated room and share the invite link, or join with a code.
            </p>
          </div>
          <Badge tone="neutral">Unrated Private Room</Badge>
        </div>

        {!isLoading && !user ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Sign in to create or join private rooms"
            description="Private friend matches use authenticated server clocks. Sign in to generate or redeem an invitation link."
            action={
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/login?next=/play/friend"
                  className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
                >
                  Sign In
                </Link>
                <Link
                  href="/play/local"
                  className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
                >
                  Play Local 1v1
                </Link>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              {activeInvite ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>Private Room Ready</CardTitle>
                      <Badge tone="warning">Waiting for Opponent</Badge>
                    </div>
                    <CardDescription>
                      Share this link or room code with your friend. The match starts automatically
                      when they accept.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                      <div className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                        Room Code
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold text-[var(--text)]">
                        {activeInvite.token}
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-muted)]">
                        Expires at{' '}
                        {new Date(activeInvite.invitation.expiresAtMs).toLocaleTimeString()}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary" onClick={() => void handleCopy()}>
                        {copied ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>Copied Link</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" aria-hidden="true" />
                            <span>Copy Invite Link</span>
                          </>
                        )}
                      </Button>
                      <Button variant="secondary" onClick={() => void handleRevoke()}>
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Cancel Room</span>
                      </Button>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Listening for opponent connection…</span>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle>Create Private Room</CardTitle>
                    <CardDescription>
                      Private friend games are always unrated and do not affect competitive ratings.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-5">
                    <div>
                      <p className="mb-2 text-sm font-medium text-[var(--text)]">Time Control</p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {presets.map((preset) => {
                          const selected = selectedPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setSelectedPreset(preset.id)}
                              className={`flex flex-col items-start rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                                selected
                                  ? 'border-[var(--action)] bg-[var(--action)]/10'
                                  : 'border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--text-muted)]'
                              }`}
                            >
                              <span className="text-sm font-semibold text-[var(--text)]">
                                {preset.label}
                              </span>
                              <span className="text-xs capitalize text-[var(--text-muted)]">
                                {preset.category}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-sm font-medium text-[var(--text)]">Your Colour</p>
                      <div className="flex flex-wrap gap-2">
                        {COLOR_OPTIONS.map((opt) => (
                          <Button
                            key={opt.id}
                            variant={colorPreference === opt.id ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => setColorPreference(opt.id)}
                          >
                            {opt.label}
                          </Button>
                        ))}
                      </div>
                    </div>

                    {error ? (
                      <p className="text-sm font-medium text-[var(--danger)]">{error}</p>
                    ) : null}

                    <div>
                      <Button
                        variant="primary"
                        onClick={() => void handleCreateRoom()}
                        disabled={creating}
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        <span>{creating ? 'Creating Room…' : 'Create Invite Link'}</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Join by Code</CardTitle>
                <CardDescription>
                  Paste a friend&apos;s room code or full invitation URL.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Input
                  label="Room code or link"
                  placeholder="Paste code or /invite/..."
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                />
                <Button variant="secondary" onClick={handleJoinByCode} disabled={!joinCode.trim()}>
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>Open Invitation</span>
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

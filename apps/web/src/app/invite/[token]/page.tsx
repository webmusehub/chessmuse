'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Clock, ShieldAlert, Swords, UserCheck } from 'lucide-react';
import type { GameSnapshot, InvitationMetadata } from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function InviteLandingPage({
  params,
}: {
  readonly params: Promise<{ readonly token: string }>;
}) {
  const { token } = use(params);
  const router = useRouter();
  const { user, session, onboardingProfile, isLoading: authLoading } = useAuth();

  const [invite, setInvite] = useState<InvitationMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [joining, setJoining] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${API_URL}/api/v1/invitations/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('NOT_FOUND');
        return (await res.json()) as { invitation: InvitationMetadata };
      })
      .then((data) => {
        if (!active) return;
        setInvite(data.invitation);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setNotFound(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!session?.access_token) return;
    setError(null);
    setJoining(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/invitations/${encodeURIComponent(token)}/redeem`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const body = (await res.json()) as {
        snapshot?: GameSnapshot;
        error?: { message: string };
      };
      if (!res.ok || !body.snapshot) {
        setError(body.error?.message || 'Unable to join private match.');
        return;
      }
      router.push(`/game/${body.snapshot.gameId}`);
    } catch {
      setError('Server unreachable. Please try again.');
    } finally {
      setJoining(false);
    }
  };

  const isHost = Boolean(
    invite && onboardingProfile?.handle && invite.hostHandle === onboardingProfile.handle,
  );
  const minutes = invite ? Math.round(invite.baseMs / 60_000) : 0;
  const incSec = invite ? Math.round(invite.incrementMs / 1000) : 0;

  return (
    <AppShell>
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        {loading ? (
          <Skeleton className="h-56 w-full" />
        ) : notFound || !invite ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Invitation not found"
            description="This private room code is invalid or no longer exists."
            action={
              <Link
                href="/play/friend"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Create Private Room
              </Link>
            }
          />
        ) : (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Private Match Invitation</CardTitle>
                <Badge tone={invite.status === 'open' ? 'success' : 'neutral'}>
                  {invite.status}
                </Badge>
              </div>
              <CardDescription>
                Challenge from @{invite.hostHandle} ({invite.hostDisplayName})
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-3 text-sm text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  <span className="capitalize">
                    {invite.category} {minutes}+{incSec}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5 capitalize">
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  <span>Host colour: {invite.colorPreference}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5">
                  Unrated
                </span>
              </div>

              {error ? <p className="text-sm font-medium text-[var(--danger)]">{error}</p> : null}

              {invite.status !== 'open' ? (
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-[var(--text-muted)]">
                    {invite.status === 'expired'
                      ? 'This invitation has expired.'
                      : invite.status === 'cancelled'
                        ? 'This room was cancelled by the host.'
                        : invite.status === 'consumed'
                          ? 'This invitation has already been accepted.'
                          : `This invitation is ${invite.status} and cannot be redeemed.`}
                  </p>
                  {invite.gameId ? (
                    <Link
                      href={`/games/${invite.gameId}`}
                      className="inline-flex min-h-[40px] w-fit items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
                    >
                      View Game
                    </Link>
                  ) : null}
                </div>
              ) : declined ? (
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-[var(--text-muted)]">You declined this invitation.</p>
                  <Link
                    href="/home"
                    className="inline-flex min-h-[40px] w-fit items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
                  >
                    Return to Dashboard
                  </Link>
                </div>
              ) : !authLoading && !user ? (
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}
                    className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
                  >
                    Sign In to Accept
                  </Link>
                  <Link
                    href={`/register?next=${encodeURIComponent(`/invite/${token}`)}`}
                    className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
                  >
                    Create Account
                  </Link>
                </div>
              ) : isHost ? (
                <p className="text-sm text-[var(--text-muted)]">
                  You created this invitation. Share the link with a friend to begin playing.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => void handleAccept()} disabled={joining}>
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{joining ? 'Joining Match…' : 'Accept & Play'}</span>
                  </Button>
                  <Button variant="secondary" onClick={() => setDeclined(true)} disabled={joining}>
                    Decline
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

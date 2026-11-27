'use client';

import { use, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Calendar, Edit3, Play, Save, ShieldAlert } from 'lucide-react';
import type { PublicProfileResponse } from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { getMatchOutcomeLabel } from '@/lib/match-format';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { TierBadge } from '@/components/ui/tier-badge';
import { ReportDialog } from '@/components/moderation/report-dialog';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function ProfilePage({
  params,
}: {
  readonly params: Promise<{ readonly handle: string }>;
}) {
  const { handle } = use(params);
  const { session, onboardingProfile } = useAuth();

  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${API_URL}/api/v1/profiles/${encodeURIComponent(handle)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<PublicProfileResponse>) : null))
      .then((data) => {
        if (!active) return;
        setProfile(data);
        if (data) {
          setDisplayName(data.displayName);
          setBio(data.bio);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setProfile(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [handle]);

  const isOwner = Boolean(
    profile &&
    onboardingProfile?.handle &&
    onboardingProfile.handle.toLowerCase() === profile.handle.toLowerCase(),
  );

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;
    setSaveError(null);
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/me/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ displayName, bio }),
      });
      if (!res.ok) {
        setSaveError('Unable to update profile. Check name length (1–50 characters).');
        return;
      }
      const updated = (await res.json()) as {
        profile: { displayName: string; bio: string };
      };
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: updated.profile.displayName,
              bio: updated.profile.bio,
            }
          : prev,
      );
      setEditing(false);
    } catch {
      setSaveError('Server unreachable.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : !profile ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Player profile not found"
            description={`No ChessMuse player exists with handle @${handle}.`}
            action={
              <Link
                href="/leaderboards"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                View Leaderboards
              </Link>
            }
          />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4">
                  <Avatar name={profile.displayName} size="lg" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-2xl font-bold text-[var(--text)]">
                        {profile.displayName}
                      </h1>
                      <span className="text-sm text-[var(--text-muted)]">@{profile.handle}</span>
                    </div>
                    {profile.bio ? (
                      <p className="mt-1 max-w-xl text-sm text-[var(--text)]">{profile.bio}</p>
                    ) : (
                      <p className="mt-1 text-sm italic text-[var(--text-muted)]">No bio yet.</p>
                    )}
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Joined {new Date(profile.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                {isOwner ? (
                  <Button variant="secondary" size="sm" onClick={() => setEditing((v) => !v)}>
                    <Edit3 className="h-4 w-4" aria-hidden="true" />
                    <span>{editing ? 'Cancel' : 'Edit Profile'}</span>
                  </Button>
                ) : (
                  <ReportDialog targetHandle={profile.handle} />
                )}
              </CardContent>
            </Card>

            {editing && isOwner ? (
              <Card>
                <CardHeader>
                  <CardTitle>Edit Profile</CardTitle>
                  <CardDescription>Update your public display name and bio.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-4">
                    <Input
                      label="Display name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={50}
                      required
                    />
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="bio-input" className="text-sm font-medium text-[var(--text)]">
                        Bio
                      </label>
                      <textarea
                        id="bio-input"
                        rows={3}
                        maxLength={300}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        className="rounded-[var(--radius-md)] border border-[var(--control-border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--action)] focus:outline-none"
                      />
                    </div>
                    {saveError ? (
                      <p className="text-sm font-medium text-[var(--danger)]">{saveError}</p>
                    ) : null}
                    <div>
                      <Button type="submit" variant="primary" disabled={saving}>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>{saving ? 'Saving…' : 'Save Changes'}</span>
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {profile.ratings.map((r) => (
                <Card key={r.category}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="capitalize">{r.category}</CardTitle>
                      <TierBadge rating={r.rating} tier={r.tier} />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-3xl font-bold tabular-nums text-[var(--text)]">
                      {r.rating}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-muted)]">
                      {r.gamesPlayed === 0
                        ? 'Provisional (no rated games yet)'
                        : `${r.gamesPlayed} rated game${r.gamesPlayed === 1 ? '' : 's'} · Peak ${r.highestRating}${r.provisional ? ' · Provisional' : ''}`}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {profile.ratingHistory.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>Recent Rating History</CardTitle>
                  <CardDescription>
                    Latest rating changes from completed rated matches.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {profile.ratingHistory.map((pt) => (
                      <Link
                        key={`${pt.gameId}-${pt.category}`}
                        href={`/games/${pt.gameId}`}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs hover:border-[var(--action)]"
                      >
                        <span className="capitalize text-[var(--text-muted)]">{pt.category}</span>
                        <span className="font-semibold tabular-nums text-[var(--text)]">
                          {pt.ratingAfter}
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            pt.delta >= 0 ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                          }`}
                        >
                          {pt.delta >= 0 ? `+${pt.delta}` : pt.delta}
                        </span>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>Match Record</CardTitle>
                <CardDescription>
                  Total: {profile.stats.totalGames} · Wins: {profile.stats.wins} · Losses:{' '}
                  {profile.stats.losses} · Draws: {profile.stats.draws} · Win Rate:{' '}
                  {profile.stats.winPercentage}%
                </CardDescription>
              </CardHeader>
              <CardContent>
                {profile.recentMatches.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">
                    No completed public matches recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {profile.recentMatches.map((m) => {
                      const outcome = getMatchOutcomeLabel(m);
                      return (
                        <div
                          key={m.gameId}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={outcome.tone}>{outcome.label}</Badge>
                            <span className="text-sm font-medium text-[var(--text)]">
                              {m.playerColor
                                ? `vs @${outcome.opponentHandle}`
                                : outcome.opponentHandle}
                            </span>
                            <span className="text-xs capitalize text-[var(--text-muted)]">
                              {m.category} · {m.result}
                            </span>
                          </div>
                          <Link
                            href={`/games/${m.gameId}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-md)] border border-[var(--control-border)] px-3 py-1 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>Replay</span>
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}

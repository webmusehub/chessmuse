'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Swords,
  Cpu,
  UserPlus,
  Trophy,
  History,
  Settings,
  ArrowRight,
  Clock,
  Play,
} from 'lucide-react';
import {
  TIME_CONTROL_PRESETS,
  type LeaderboardResponse,
  type MatchHistoryResponse,
  type PublicProfileResponse,
} from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { TierBadge } from '@/components/ui/tier-badge';
import { EmptyState } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function DashboardPage() {
  const { user, session, onboardingProfile, isConfigured } = useAuth();
  const playerLabel =
    onboardingProfile?.displayName || onboardingProfile?.handle || user?.email || 'Guest Player';
  const presets = Object.values(TIME_CONTROL_PRESETS);

  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [recentHistory, setRecentHistory] = useState<MatchHistoryResponse | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${API_URL}/api/v1/leaderboards?category=blitz&limit=5`, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<LeaderboardResponse>) : null))
      .then((data) => {
        if (active && data) setLeaderboard(data);
      })
      .catch(() => {});

    if (onboardingProfile?.handle) {
      void fetch(`${API_URL}/api/v1/profiles/${encodeURIComponent(onboardingProfile.handle)}`, {
        cache: 'no-store',
      })
        .then((res) => (res.ok ? (res.json() as Promise<PublicProfileResponse>) : null))
        .then((data) => {
          if (active && data) setProfile(data);
        })
        .catch(() => {});
    }

    if (session?.access_token) {
      void fetch(`${API_URL}/api/v1/history?limit=5`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      })
        .then((res) => (res.ok ? (res.json() as Promise<MatchHistoryResponse>) : null))
        .then((data) => {
          if (active && data) setRecentHistory(data);
        })
        .catch(() => {});

      void fetch(`${API_URL}/api/v1/me`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      })
        .then((res) => (res.ok ? (res.json() as Promise<{ activeGameId?: string | null }>) : null))
        .then((data) => {
          if (active && data?.activeGameId) setActiveGameId(data.activeGameId);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [onboardingProfile?.handle, session?.access_token]);

  const blitzSummary = profile?.ratings.find((r) => r.category === 'blitz');

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        {/* Player Profile Summary */}
        <section className="flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <Avatar name={playerLabel} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-[var(--text)] sm:text-2xl">{playerLabel}</h1>
                <Badge tone={user ? 'success' : 'neutral'}>
                  {user ? 'Authenticated' : 'Guest Mode'}
                </Badge>
                {blitzSummary ? (
                  <TierBadge rating={blitzSummary.rating} tier={blitzSummary.tier} showRating />
                ) : null}
              </div>
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                {profile
                  ? `${profile.stats.totalGames} completed games · ${profile.stats.wins}W ${profile.stats.losses}L ${profile.stats.draws}D (${profile.stats.winPercentage}% win rate)`
                  : user
                    ? 'Competitive ratings initialize at 1200 (provisional) and update on eligible rated matches.'
                    : isConfigured
                      ? 'Sign in to track online ratings and match history, or play Local 1v1 right away.'
                      : 'Supabase auth is not configured yet. Local 1v1 chess is fully available.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeGameId ? (
              <Link
                href={`/game/${activeGameId}`}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] bg-[var(--action)] px-3.5 py-2 text-sm font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Resume Active Match</span>
              </Link>
            ) : null}
            {onboardingProfile?.handle ? (
              <Link
                href={`/profile/${encodeURIComponent(onboardingProfile.handle)}`}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--control-border)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
              >
                <span>My Profile</span>
              </Link>
            ) : null}
            <Link
              href="/settings"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--control-border)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Settings</span>
            </Link>
          </div>
        </section>

        {/* Primary Play Modes */}
        <section aria-labelledby="play-modes-title" className="flex flex-col gap-3">
          <h2 id="play-modes-title" className="text-lg font-semibold text-[var(--text)]">
            Play Chess
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card interactive>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Swords className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="success">Ready</Badge>
                </div>
                <CardTitle>Play Online</CardTitle>
                <CardDescription>
                  Real human matchmaking with server-authoritative clocks.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/online"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"
                >
                  <span>Find Match</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>

            <Card interactive>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <UserPlus className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="success">Ready</Badge>
                </div>
                <CardTitle>Play with Friends</CardTitle>
                <CardDescription>
                  Create an expiring private room link for casual 1v1 matches.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/friend"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
                >
                  <span>Create Room</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>

            <Card interactive>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Cpu className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="success">Ready</Badge>
                </div>
                <CardTitle>Play Against AI</CardTitle>
                <CardDescription>
                  Stockfish WASM browser bot presets (Beginner, Intermediate, Advanced).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/bot"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
                >
                  <span>Play AI Bot</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>

            <Card interactive>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Users className="h-5 w-5 text-[var(--success)]" aria-hidden="true" />
                  <Badge tone="success">Ready</Badge>
                </div>
                <CardTitle>Local Multiplayer</CardTitle>
                <CardDescription>
                  Same-device 1v1 with clocks, undo, draw claims, and PGN export.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/local"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--control-border)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
                >
                  <span>Play Local 1v1</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Time Control Pools & Ratings */}
        <section aria-labelledby="pools-title" className="flex flex-col gap-3">
          <h2 id="pools-title" className="text-lg font-semibold text-[var(--text)]">
            Ratings & Time Controls
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {presets.map((preset) => {
              const summary = profile?.ratings.find((r) => r.category === preset.category);
              return (
                <Card key={preset.id}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold capitalize text-[var(--primary)]">
                        <Clock className="h-4 w-4" aria-hidden="true" />
                        {preset.category}
                      </span>
                      {summary ? (
                        <TierBadge rating={summary.rating} tier={summary.tier} />
                      ) : (
                        <Badge tone="neutral">1200 Provisional</Badge>
                      )}
                    </div>
                    <CardTitle className="tabular-nums text-2xl">
                      {summary ? `${summary.rating} · ` : ''}
                      {preset.label}
                    </CardTitle>
                    <CardDescription>
                      {summary
                        ? `${summary.gamesPlayed} rated game${summary.gamesPlayed === 1 ? '' : 's'} · Peak ${summary.highestRating}`
                        : preset.accessibleLabel}
                    </CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Recent Matches & Leaderboard Preview */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-labelledby="recent-matches-title" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="recent-matches-title" className="text-lg font-semibold text-[var(--text)]">
                Recent Matches
              </h2>
              {user ? (
                <Link
                  href="/history"
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  View all
                </Link>
              ) : null}
            </div>
            {recentHistory && recentHistory.items.length > 0 ? (
              <Card>
                <CardContent className="divide-y divide-[var(--border)] p-0">
                  {recentHistory.items.map((m) => (
                    <div
                      key={m.gameId}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
                          <Badge
                            tone={
                              m.myOutcome === 'win'
                                ? 'success'
                                : m.myOutcome === 'loss'
                                  ? 'danger'
                                  : 'neutral'
                            }
                          >
                            {m.myOutcome.toUpperCase()}
                          </Badge>
                          <span>vs @{m.opponentHandle}</span>
                        </div>
                        <div className="text-xs capitalize text-[var(--text-muted)]">
                          {m.category} · {m.mode} · {m.result}
                        </div>
                      </div>
                      <Link
                        href={`/games/${m.gameId}`}
                        className="text-xs font-medium text-[var(--primary)] hover:underline"
                      >
                        Replay
                      </Link>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : (
              <EmptyState
                icon={<History className="h-5 w-5" aria-hidden="true" />}
                title="No online matches recorded"
                description="Completed online and private friend games appear here. Local 1v1 and AI games stay on your device."
                action={
                  <Link
                    href="/play/online"
                    className="text-sm font-medium text-[var(--primary)] hover:underline"
                  >
                    Play an online match
                  </Link>
                }
              />
            )}
          </section>

          <section aria-labelledby="leaderboard-preview-title" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2
                id="leaderboard-preview-title"
                className="text-lg font-semibold text-[var(--text)]"
              >
                Blitz Leaderboard Preview
              </h2>
              <Link
                href="/leaderboards"
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Open Leaderboards
              </Link>
            </div>
            {leaderboard && leaderboard.entries.length > 0 ? (
              <Card>
                <CardContent className="divide-y divide-[var(--border)] p-0">
                  {leaderboard.entries.map((entry) => (
                    <div
                      key={entry.handle}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                          #{entry.rank}
                        </span>
                        <Link
                          href={`/profile/${entry.handle}`}
                          className="text-sm font-medium text-[var(--text)] hover:underline"
                        >
                          @{entry.handle}
                        </Link>
                        <TierBadge rating={entry.rating} tier={entry.tier} />
                      </div>
                      <span className="font-bold tabular-nums text-sm text-[var(--text)]">
                        {entry.rating}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : (
              <EmptyState
                icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
                title="No ranked players yet"
                description="Leaderboards populate strictly from verified rated matches. No sample rankings are displayed."
                action={
                  <Link
                    href="/leaderboards"
                    className="text-sm font-medium text-[var(--primary)] hover:underline"
                  >
                    Open Leaderboards
                  </Link>
                }
              />
            )}
          </section>
        </div>

        {/* Upcoming Features (Explicitly non-interactive / gated) */}
        <section aria-labelledby="upcoming-title" className="flex flex-col gap-3">
          <h2 id="upcoming-title" className="text-lg font-semibold text-[var(--text)]">
            Upcoming Roadmap (Later Gates)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { title: 'College Tournaments', gate: 'Gate G6 (P1)' },
              { title: 'Tactical Puzzles', gate: 'Gate G6 (P1)' },
              { title: 'Post-Game Analysis', gate: 'Gate G6 (P1)' },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 opacity-75"
              >
                <span className="text-sm font-medium text-[var(--text)]">{item.title}</span>
                <Badge tone="neutral">{item.gate}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Swords,
  Users,
} from 'lucide-react';
import type {
  AdminAuditItem,
  AdminMatchItem,
  AdminOverviewResponse,
  AdminReportItem,
  AdminUserDetailResponse,
  AdminUserSummary,
  FairPlayFlagItem,
  SanctionKind,
  StaffRole,
  TimeControlPresetId,
} from '@chessmuse/contracts';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState, Skeleton } from '@/components/ui/states';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type AdminTab = 'overview' | 'users' | 'matches' | 'reports' | 'settings';

export default function AdminDashboardPage() {
  const { user, session, isLoading: authLoading } = useAuth();
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [checkingRole, setCheckingRole] = useState(true);
  const [tab, setTab] = useState<AdminTab>('overview');

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserDetailResponse | null>(null);
  const [sanctionKind, setSanctionKind] = useState<SanctionKind>('warning');
  const [sanctionReason, setSanctionReason] = useState('');

  const [matches, setMatches] = useState<AdminMatchItem[]>([]);
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [reportFilter, setReportFilter] = useState<string>('open');
  const [fairPlayFlags, setFairPlayFlags] = useState<FairPlayFlagItem[]>([]);
  const [resolutionReason, setResolutionReason] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');

  const [auditLogs, setAuditLogs] = useState<AdminAuditItem[]>([]);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [rankedEnabled, setRankedEnabled] = useState(false);
  const [maxActiveGames, setMaxActiveGames] = useState(20);
  const [enabledPresets, setEnabledPresets] = useState<TimeControlPresetId[]>(['rapid_10_0']);
  const [settingsReason, setSettingsReason] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const authHeaders = useCallback(() => {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.access_token ?? ''}`,
    };
  }, [session?.access_token]);

  useEffect(() => {
    if (authLoading || !session?.access_token) return;
    let active = true;
    void fetch(`${API_URL}/api/v1/me`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: 'no-store',
    })
      .then((res) =>
        res.ok ? (res.json() as Promise<{ player?: { staffRole?: StaffRole } }>) : null,
      )
      .then((data) => {
        if (!active) return;
        setStaffRole(data?.player?.staffRole ?? 'player');
        setCheckingRole(false);
      })
      .catch(() => {
        if (!active) return;
        setStaffRole('player');
        setCheckingRole(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, session?.access_token]);

  const effectiveCheckingRole = authLoading || (Boolean(session?.access_token) && checkingRole);
  const effectiveStaffRole: StaffRole = session?.access_token ? (staffRole ?? 'player') : 'player';
  const isStaff = effectiveStaffRole === 'moderator' || effectiveStaffRole === 'admin';
  const isAdmin = effectiveStaffRole === 'admin';

  const loadOverview = useCallback(async () => {
    if (!isStaff || !session?.access_token) return;
    const res = await fetch(`${API_URL}/api/v1/admin/overview`, {
      headers: authHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as AdminOverviewResponse;
      setOverview(data);
      setMaintenanceMode(data.settings.maintenanceMode);
      setRegistrationEnabled(data.settings.registrationEnabled);
      setRankedEnabled(data.settings.rankedEnabled);
      setMaxActiveGames(data.settings.maxActiveGames);
      setEnabledPresets([...data.settings.enabledPresets]);
    }
  }, [authHeaders, isStaff, session?.access_token]);

  const loadUsers = useCallback(async () => {
    if (!isStaff || !session?.access_token) return;
    const params = new URLSearchParams();
    if (userQuery.trim()) params.set('q', userQuery.trim());
    const res = await fetch(`${API_URL}/api/v1/admin/users?${params.toString()}`, {
      headers: authHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { users: AdminUserSummary[] };
      setUsers(data.users);
    }
  }, [authHeaders, isStaff, session?.access_token, userQuery]);

  const loadMatches = useCallback(async () => {
    if (!isStaff || !session?.access_token) return;
    const params = new URLSearchParams();
    if (flaggedOnly) params.set('flagged', 'true');
    const res = await fetch(`${API_URL}/api/v1/admin/games?${params.toString()}`, {
      headers: authHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { games: AdminMatchItem[] };
      setMatches(data.games);
    }
  }, [authHeaders, flaggedOnly, isStaff, session?.access_token]);

  const loadReportsAndFlags = useCallback(async () => {
    if (!isStaff || !session?.access_token) return;
    const [rRes, fRes] = await Promise.all([
      fetch(`${API_URL}/api/v1/admin/reports?status=${encodeURIComponent(reportFilter)}`, {
        headers: authHeaders(),
        cache: 'no-store',
      }),
      fetch(`${API_URL}/api/v1/admin/fair-play`, {
        headers: authHeaders(),
        cache: 'no-store',
      }),
    ]);
    if (rRes.ok) {
      const data = (await rRes.json()) as { reports: AdminReportItem[] };
      setReports(data.reports);
    }
    if (fRes.ok) {
      const data = (await fRes.json()) as { flags: FairPlayFlagItem[] };
      setFairPlayFlags(data.flags);
    }
  }, [authHeaders, isStaff, reportFilter, session?.access_token]);

  const loadAudit = useCallback(async () => {
    if (!isAdmin || !session?.access_token) return;
    const res = await fetch(`${API_URL}/api/v1/admin/audit`, {
      headers: authHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { logs: AdminAuditItem[] };
      setAuditLogs(data.logs);
    }
  }, [authHeaders, isAdmin, session?.access_token]);

  useEffect(() => {
    if (!isStaff) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      if (tab === 'overview') await loadOverview();
      else if (tab === 'users') await loadUsers();
      else if (tab === 'matches') await loadMatches();
      else if (tab === 'reports') await loadReportsAndFlags();
      else if (tab === 'settings') {
        await loadOverview();
        await loadAudit();
      }
    });
    return () => {
      active = false;
    };
  }, [isStaff, loadAudit, loadMatches, loadOverview, loadReportsAndFlags, loadUsers, tab]);

  const inspectUser = async (playerId: string) => {
    const res = await fetch(`${API_URL}/api/v1/admin/users/${playerId}`, {
      headers: authHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      setSelectedUser((await res.json()) as AdminUserDetailResponse);
    }
  };

  const handleIssueSanction = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !sanctionReason.trim()) return;
    setStatusMessage(null);
    const res = await fetch(`${API_URL}/api/v1/admin/sanctions`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        playerId: selectedUser.user.id,
        kind: sanctionKind,
        reason: sanctionReason.trim(),
      }),
    });
    if (res.ok) {
      setSanctionReason('');
      setStatusMessage(`Issued ${sanctionKind} to @${selectedUser.user.handle}.`);
      await inspectUser(selectedUser.user.id);
      await loadUsers();
    }
  };

  const handleRevokeSanction = async (sanctionId: string) => {
    if (!selectedUser) return;
    const res = await fetch(`${API_URL}/api/v1/admin/sanctions/${sanctionId}/revoke`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ reason: 'Revoked via admin console' }),
    });
    if (res.ok) {
      setStatusMessage('Sanction revoked.');
      await inspectUser(selectedUser.user.id);
      await loadUsers();
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'reviewing' | 'resolved' | 'dismissed',
    sanctionKindOpt?: SanctionKind,
  ) => {
    const reason = resolutionReason.trim() || `Marked ${status} by staff`;
    const res = await fetch(`${API_URL}/api/v1/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        status,
        moderatorNotes: resolutionNotes.trim(),
        reason,
        sanction: sanctionKindOpt ? { kind: sanctionKindOpt } : undefined,
      }),
    });
    if (res.ok) {
      setResolutionReason('');
      setResolutionNotes('');
      setStatusMessage(`Report updated to ${status}.`);
      await loadReportsAndFlags();
    }
  };

  const handleReviewFlag = async (flagId: string, status: 'reviewed' | 'dismissed') => {
    const res = await fetch(`${API_URL}/api/v1/admin/fair-play/${flagId}/review`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ status, reason: `Flag ${status} by moderator` }),
    });
    if (res.ok) {
      await loadReportsAndFlags();
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !settingsReason.trim()) return;
    const res = await fetch(`${API_URL}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({
        maintenanceMode,
        registrationEnabled,
        rankedEnabled,
        maxActiveGames,
        enabledPresets,
        reason: settingsReason.trim(),
      }),
    });
    if (res.ok) {
      setSettingsReason('');
      setStatusMessage('System settings updated and audited.');
      await loadOverview();
      await loadAudit();
    }
  };

  const togglePreset = (preset: TimeControlPresetId) => {
    setEnabledPresets((prev) =>
      prev.includes(preset)
        ? prev.length > 1
          ? prev.filter((p) => p !== preset)
          : prev
        : [...prev, preset],
    );
  };

  return (
    <AppShell>
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        {effectiveCheckingRole ? (
          <Skeleton className="h-64 w-full" />
        ) : !user || !isStaff ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Restricted Administration Area"
            description="You do not have moderator or administrator permissions to access this console."
            action={
              <Link
                href="/home"
                className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Return to Dashboard
              </Link>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
                  Admin &amp; Moderation Console
                </h1>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  Signed in with{' '}
                  <span className="font-semibold capitalize">{effectiveStaffRole}</span> privileges.
                  All moderation and setting changes are recorded in an append-only audit log.
                </p>
              </div>
              <Badge tone="success">{effectiveStaffRole.toUpperCase()}</Badge>
            </div>

            {statusMessage ? (
              <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--success)]/40 bg-[var(--success)]/10 px-4 py-2.5 text-sm text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: Activity },
                  { id: 'users', label: 'Users', icon: Users },
                  { id: 'matches', label: 'Matches', icon: Swords },
                  { id: 'reports', label: 'Reports & Fair Play', icon: FileWarning },
                  ...(isAdmin
                    ? [{ id: 'settings' as const, label: 'System Settings', icon: Settings }]
                    : []),
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <Button
                    key={item.id}
                    variant={tab === item.id ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setTab(item.id)}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Button>
                );
              })}
            </div>

            {tab === 'overview' && overview ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Total Users', value: overview.totalUsers },
                  { label: 'Active Accounts', value: overview.activeUsers },
                  { label: 'Active Matches', value: overview.activeMatches },
                  { label: 'Completed Matches', value: overview.completedMatches },
                  { label: 'Ranked Matches', value: overview.rankedMatches },
                  {
                    label: 'Casual / Private',
                    value: `${overview.casualMatches} / ${overview.privateMatches}`,
                  },
                  { label: 'Pending Reports', value: overview.pendingReports },
                  { label: 'Suspended / Banned', value: overview.suspendedAccounts },
                ].map((stat) => (
                  <Card key={stat.label}>
                    <CardHeader>
                      <CardDescription>{stat.label}</CardDescription>
                      <CardTitle className="text-2xl tabular-nums">{stat.value}</CardTitle>
                    </CardHeader>
                  </Card>
                ))}
                <Card className="sm:col-span-2 lg:col-span-4">
                  <CardHeader>
                    <CardTitle>Server Health &amp; Database Metrics</CardTitle>
                    <CardDescription>
                      Persistence: {overview.serverHealth.persistenceMode} · RSS:{' '}
                      {overview.serverHealth.memoryRssMb} MB · Heap:{' '}
                      {overview.serverHealth.heapUsedMb} MB · Uptime:{' '}
                      {Math.round(overview.serverHealth.uptimeMs / 1000)}s · Rows (Profiles:{' '}
                      {overview.databaseMetrics.totalProfilesRows}, Games:{' '}
                      {overview.databaseMetrics.totalGamesRows}, Moves:{' '}
                      {overview.databaseMetrics.totalMovesRows})
                    </CardDescription>
                  </CardHeader>
                </Card>
              </div>
            ) : null}

            {tab === 'users' ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>User Directory</CardTitle>
                    <div className="mt-2 flex gap-2">
                      <Input
                        label="Search handle or name"
                        placeholder="Search…"
                        value={userQuery}
                        onChange={(e) => setUserQuery(e.target.value)}
                      />
                      <Button variant="secondary" size="sm" onClick={() => void loadUsers()}>
                        <Search className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y divide-[var(--border)]">
                    {users.map((u) => (
                      <div key={u.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-medium">
                            <span>@{u.handle}</span>
                            {u.staffRole !== 'player' ? (
                              <Badge tone="success">{u.staffRole}</Badge>
                            ) : null}
                            {u.activeSanction ? (
                              <Badge tone="danger">{u.activeSanction}</Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-[var(--text-muted)]">
                            {u.displayName} · {u.status}
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void inspectUser(u.id)}
                        >
                          Inspect
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>
                      {selectedUser ? `Inspect @${selectedUser.user.handle}` : 'Select a User'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    {!selectedUser ? (
                      <p className="text-sm text-[var(--text-muted)]">
                        Choose a player from the directory to view sanctions, flags, and issue
                        moderation actions.
                      </p>
                    ) : (
                      <>
                        <form
                          onSubmit={(e) => void handleIssueSanction(e)}
                          className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3"
                        >
                          <div className="text-sm font-semibold">Issue Sanction</div>
                          <select
                            aria-label="Sanction kind"
                            value={sanctionKind}
                            onChange={(e) => setSanctionKind(e.target.value as SanctionKind)}
                            className="min-h-[38px] rounded-[var(--radius-md)] border border-[var(--control-border)] bg-[var(--surface)] px-3 text-sm"
                          >
                            <option value="warning">Warning</option>
                            <option value="online_suspension">Online Suspension</option>
                            <option value="account_ban">Account Ban</option>
                          </select>
                          <Input
                            label="Reason"
                            value={sanctionReason}
                            onChange={(e) => setSanctionReason(e.target.value)}
                            required
                            minLength={3}
                          />
                          <Button type="submit" variant="primary" size="sm">
                            <Shield className="h-4 w-4" aria-hidden="true" />
                            <span>Apply Sanction</span>
                          </Button>
                        </form>

                        <div>
                          <div className="mb-2 text-sm font-semibold">
                            Sanctions ({selectedUser.sanctions.length})
                          </div>
                          {selectedUser.sanctions.length === 0 ? (
                            <p className="text-xs text-[var(--text-muted)]">
                              No sanctions on record.
                            </p>
                          ) : (
                            <div className="flex flex-col gap-2">
                              {selectedUser.sanctions.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex items-center justify-between rounded border border-[var(--border)] p-2 text-xs"
                                >
                                  <div>
                                    <span className="font-semibold uppercase">{s.kind}</span>:{' '}
                                    {s.reason}
                                    {s.revokedAt ? ' (Revoked)' : ''}
                                  </div>
                                  {!s.revokedAt ? (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => void handleRevokeSanction(s.id)}
                                    >
                                      Revoke
                                    </Button>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : null}

            {tab === 'matches' ? (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>Match Inspector</CardTitle>
                    <Button
                      variant={flaggedOnly ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => setFlaggedOnly((v) => !v)}
                    >
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      <span>{flaggedOnly ? 'Showing Flagged Only' : 'Filter Flagged'}</span>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="divide-y divide-[var(--border)]">
                  {matches.map((m) => (
                    <div
                      key={m.gameId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <div className="font-medium">
                          @{m.whiteHandle} vs @{m.blackHandle}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {m.category} · {m.mode} · {m.status} · {m.result ?? '*'} (
                          {m.termination ?? 'active'}) · {m.ply} plies
                          {m.flagCount > 0 ? ` · ${m.flagCount} fair-play flag(s)` : ''}
                        </div>
                      </div>
                      <Link
                        href={`/games/${m.gameId}`}
                        className="rounded border border-[var(--control-border)] px-3 py-1 text-xs font-medium hover:bg-[var(--surface-raised)]"
                      >
                        Replay
                      </Link>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}

            {tab === 'reports' ? (
              <div className="flex flex-col gap-6">
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle>Player Reports</CardTitle>
                      <div className="flex gap-2">
                        {(['open', 'reviewing', 'resolved', 'dismissed'] as const).map((s) => (
                          <Button
                            key={s}
                            variant={reportFilter === s ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => setReportFilter(s)}
                          >
                            {s}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label="Resolution reason (for audit log)"
                        value={resolutionReason}
                        onChange={(e) => setResolutionReason(e.target.value)}
                        placeholder="e.g. Verified evidence"
                      />
                      <Input
                        label="Moderator notes"
                        value={resolutionNotes}
                        onChange={(e) => setResolutionNotes(e.target.value)}
                        placeholder="Internal notes"
                      />
                    </div>
                    {reports.length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)]">No reports in this state.</p>
                    ) : (
                      <div className="divide-y divide-[var(--border)]">
                        {reports.map((r) => (
                          <div key={r.id} className="flex flex-col gap-2 py-3 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <Badge tone="warning">{r.category}</Badge>{' '}
                                <span className="font-semibold">@{r.targetHandle}</span>{' '}
                                <span className="text-xs text-[var(--text-muted)]">
                                  reported by @{r.reporterHandle}
                                </span>
                              </div>
                              {r.gameId ? (
                                <Link
                                  href={`/games/${r.gameId}`}
                                  className="text-xs text-[var(--primary)] underline"
                                >
                                  View Match
                                </Link>
                              ) : null}
                            </div>
                            <p className="text-xs text-[var(--text)]">{r.description}</p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleResolveReport(r.id, 'dismissed')}
                              >
                                Dismiss
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  void handleResolveReport(r.id, 'resolved', 'warning')
                                }
                              >
                                Resolve + Warn
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  void handleResolveReport(r.id, 'resolved', 'online_suspension')
                                }
                              >
                                Resolve + Suspend
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Fair-Play Evidence Indicators</CardTitle>
                    <CardDescription>
                      Automated heuristics flag anomalies for human review only. No automatic bans
                      are issued.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y divide-[var(--border)]">
                    {fairPlayFlags.length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)]">
                        No fair-play flags recorded.
                      </p>
                    ) : (
                      fairPlayFlags.map((f) => (
                        <div
                          key={f.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div>
                            <Badge tone={f.severity === 'high' ? 'danger' : 'warning'}>
                              {f.indicator}
                            </Badge>{' '}
                            <span className="font-semibold">@{f.playerHandle}</span> · {f.status}
                          </div>
                          {f.status === 'open' ? (
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleReviewFlag(f.id, 'reviewed')}
                              >
                                Mark Reviewed
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleReviewFlag(f.id, 'dismissed')}
                              >
                                Dismiss
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : null}

            {tab === 'settings' && isAdmin ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Platform Controls (Admin Only)</CardTitle>
                    <CardDescription>
                      Changes are audited and immediately govern matchmaking &amp; capacity limits.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={(e) => void handleSaveSettings(e)}
                      className="flex flex-col gap-4 text-sm"
                    >
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={maintenanceMode}
                          onChange={(e) => setMaintenanceMode(e.target.checked)}
                        />
                        <span>Maintenance Mode (pause new online matches)</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={registrationEnabled}
                          onChange={(e) => setRegistrationEnabled(e.target.checked)}
                        />
                        <span>Public Registration Enabled</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={rankedEnabled}
                          onChange={(e) => setRankedEnabled(e.target.checked)}
                        />
                        <span>Ranked Matchmaking Enabled (keep false until G5 checks pass)</span>
                      </label>
                      <Input
                        label="Max Active Games"
                        type="number"
                        min={1}
                        max={200}
                        value={String(maxActiveGames)}
                        onChange={(e) => setMaxActiveGames(Number(e.target.value) || 20)}
                      />
                      <div>
                        <div className="mb-1.5 font-medium">Enabled Time Controls</div>
                        <div className="flex flex-wrap gap-2">
                          {(['rapid_10_0', 'blitz_3_2', 'bullet_1_0'] as const).map((p) => (
                            <Button
                              key={p}
                              type="button"
                              size="sm"
                              variant={enabledPresets.includes(p) ? 'primary' : 'secondary'}
                              onClick={() => togglePreset(p)}
                            >
                              {p}
                            </Button>
                          ))}
                        </div>
                      </div>
                      <Input
                        label="Audit Reason"
                        required
                        minLength={3}
                        value={settingsReason}
                        onChange={(e) => setSettingsReason(e.target.value)}
                        placeholder="Reason for configuration change"
                      />
                      <Button type="submit" variant="primary">
                        Save System Settings
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Moderation Audit Log</CardTitle>
                  </CardHeader>
                  <CardContent className="max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto text-xs">
                    {auditLogs.map((a) => (
                      <div key={a.id} className="py-2">
                        <div className="font-semibold">
                          @{a.actorHandle} → {a.action}
                          {a.targetHandle ? ` (@${a.targetHandle})` : ''}
                        </div>
                        <div className="text-[var(--text-muted)]">{a.reason}</div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}

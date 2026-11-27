import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  AdminAuditItem,
  AdminMatchItem,
  AdminOverviewResponse,
  AdminReportItem,
  AdminSanctionItem,
  AdminUserDetailResponse,
  AdminUserSummary,
  FairPlayFlagItem,
  FairPlayIndicator,
  ReportCategory,
  ResolveReportInput,
  SanctionKind,
  StaffRole,
  SystemSettingsState,
  SystemSettingsUpdateInput,
  TimeControlPresetId,
} from '@chessmuse/contracts';
import type { InMemoryGameRepository } from './repository.js';

export interface AdminRepository {
  getStaffRole(playerId: string): Promise<StaffRole>;
  grantStaffRole(playerId: string, role: 'moderator' | 'admin', grantedBy: string): Promise<void>;
  getSystemSettings(): Promise<SystemSettingsState>;
  updateSystemSettings(
    actorId: string,
    input: SystemSettingsUpdateInput,
  ): Promise<SystemSettingsState>;
  createReport(params: {
    reporterId: string;
    targetHandle: string;
    gameId?: string;
    category: ReportCategory;
    description: string;
  }): Promise<
    | { ok: true; reportId: string }
    | { ok: false; code: 'VALIDATION_ERROR' | 'RATE_LIMITED'; message: string }
  >;
  recordFairPlayFlag(params: {
    playerId: string;
    gameId: string | null;
    indicator: FairPlayIndicator;
    severity: 'low' | 'medium' | 'high';
    details: Record<string, unknown>;
  }): Promise<void>;
  getAdminOverview(
    uptimeMs: number,
    persistenceMode: 'memory' | 'postgres',
  ): Promise<AdminOverviewResponse>;
  searchAdminUsers(params: {
    query?: string;
    status?: string;
    limit?: number;
  }): Promise<AdminUserSummary[]>;
  getAdminUserDetail(playerId: string): Promise<AdminUserDetailResponse | null>;
  issueSanction(params: {
    actorId: string;
    playerId: string;
    kind: SanctionKind;
    reason: string;
    endsAt?: string;
    reportId?: string;
  }): Promise<{ ok: true; sanctionId: string } | { ok: false; message: string }>;
  revokeSanction(params: { actorId: string; sanctionId: string; reason: string }): Promise<boolean>;
  getAdminMatches(params: {
    status?: string;
    flaggedOnly?: boolean;
    limit?: number;
  }): Promise<AdminMatchItem[]>;
  getAdminReports(params: { status?: string; limit?: number }): Promise<AdminReportItem[]>;
  resolveAdminReport(params: {
    actorId: string;
    reportId: string;
    input: ResolveReportInput;
  }): Promise<
    { ok: true; targetId?: string; sanctionKind?: SanctionKind } | { ok: false; message: string }
  >;
  getFairPlayFlags(params: { status?: string; limit?: number }): Promise<FairPlayFlagItem[]>;
  reviewFairPlayFlag(params: {
    actorId: string;
    flagId: string;
    status: 'reviewed' | 'dismissed';
    reason: string;
  }): Promise<boolean>;
  getAdminAuditLog(limit?: number): Promise<AdminAuditItem[]>;
}

/**
 * In-memory Admin/Moderation/FairPlay repository for isolated Vitest & Playwright tests.
 */
export class InMemoryAdminRepository implements AdminRepository {
  private readonly staffRoles = new Map<string, StaffRole>();
  private readonly reports: Array<{
    id: string;
    reporterId: string;
    targetId: string;
    gameId: string | null;
    category: string;
    description: string;
    status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
    moderatorNotes: string;
    createdAt: string;
    reviewedAt: string | null;
  }> = [];
  private readonly sanctions: Array<AdminSanctionItem & { issuedBy: string }> = [];
  private readonly flags: Array<FairPlayFlagItem> = [];
  private readonly audits: Array<{
    id: string;
    actorId: string;
    targetId: string | null;
    action: string;
    reason: string;
    createdAt: string;
  }> = [];
  private settings: SystemSettingsState;

  constructor(
    private readonly gameRepo: InMemoryGameRepository,
    initialSettings?: Partial<SystemSettingsState>,
  ) {
    this.settings = {
      maintenanceMode: initialSettings?.maintenanceMode ?? false,
      registrationEnabled: initialSettings?.registrationEnabled ?? true,
      maxActiveGames: initialSettings?.maxActiveGames ?? 20,
      enabledPresets: initialSettings?.enabledPresets ?? ['rapid_10_0'],
      rankedEnabled: initialSettings?.rankedEnabled ?? false,
      updatedAt: new Date().toISOString(),
    };
  }

  async getStaffRole(playerId: string): Promise<StaffRole> {
    return this.staffRoles.get(playerId) ?? 'player';
  }

  async grantStaffRole(
    playerId: string,
    role: 'moderator' | 'admin',
    grantedBy: string,
  ): Promise<void> {
    this.staffRoles.set(playerId, role);
    this.audits.unshift({
      id: randomUUID(),
      actorId: grantedBy,
      targetId: playerId,
      action: `grant_${role}`,
      reason: `Assigned ${role} role`,
      createdAt: new Date().toISOString(),
    });
  }

  async getSystemSettings(): Promise<SystemSettingsState> {
    return this.settings;
  }

  async updateSystemSettings(
    actorId: string,
    input: SystemSettingsUpdateInput,
  ): Promise<SystemSettingsState> {
    this.settings = {
      maintenanceMode: input.maintenanceMode ?? this.settings.maintenanceMode,
      registrationEnabled: input.registrationEnabled ?? this.settings.registrationEnabled,
      maxActiveGames: input.maxActiveGames ?? this.settings.maxActiveGames,
      enabledPresets: input.enabledPresets ?? this.settings.enabledPresets,
      rankedEnabled: input.rankedEnabled ?? this.settings.rankedEnabled,
      updatedAt: new Date().toISOString(),
    };
    this.audits.unshift({
      id: randomUUID(),
      actorId,
      targetId: null,
      action: 'update_system_settings',
      reason: input.reason,
      createdAt: new Date().toISOString(),
    });
    return this.settings;
  }

  async createReport(params: {
    reporterId: string;
    targetHandle: string;
    gameId?: string;
    category: ReportCategory;
    description: string;
  }): Promise<
    | { ok: true; reportId: string }
    | { ok: false; code: 'VALIDATION_ERROR' | 'RATE_LIMITED'; message: string }
  > {
    const target = await this.gameRepo.getPublicProfileByHandle(params.targetHandle);
    if (!target) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Target player not found.' };
    }
    const users = await this.searchAdminUsers({ query: params.targetHandle });
    const targetUser = users.find((u) => u.handle === params.targetHandle.toLowerCase());
    if (!targetUser) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Target player not found.' };
    }
    if (targetUser.id === params.reporterId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'You cannot report yourself.' };
    }
    const duplicate = this.reports.find(
      (r) =>
        r.reporterId === params.reporterId &&
        r.targetId === targetUser.id &&
        (r.gameId ?? null) === (params.gameId ?? null) &&
        Date.now() - new Date(r.createdAt).getTime() < 86_400_000,
    );
    if (duplicate) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'You have already submitted a report for this player/match recently.',
      };
    }
    const id = randomUUID();
    this.reports.unshift({
      id,
      reporterId: params.reporterId,
      targetId: targetUser.id,
      gameId: params.gameId ?? null,
      category: params.category,
      description: params.description,
      status: 'open',
      moderatorNotes: '',
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    });
    return { ok: true, reportId: id };
  }

  async recordFairPlayFlag(params: {
    playerId: string;
    gameId: string | null;
    indicator: FairPlayIndicator;
    severity: 'low' | 'medium' | 'high';
    details: Record<string, unknown>;
  }): Promise<void> {
    const prof = await this.gameRepo.getProfileById(params.playerId);
    this.flags.unshift({
      id: randomUUID(),
      playerId: params.playerId,
      playerHandle: prof?.handle ?? 'unknown',
      gameId: params.gameId,
      indicator: params.indicator,
      severity: params.severity,
      details: params.details,
      status: 'open',
      createdAt: new Date().toISOString(),
    });
  }

  async getAdminOverview(
    uptimeMs: number,
    persistenceMode: 'memory' | 'postgres',
  ): Promise<AdminOverviewResponse> {
    const profiles = Array.from(
      (this.gameRepo as unknown as { profiles: Map<string, { status: string }> }).profiles.values(),
    );
    const games = Array.from(
      (
        this.gameRepo as unknown as {
          games: Map<string, { status: string; mode: string; rated: boolean; moves: unknown[] }>;
        }
      ).games.values(),
    );
    const activeSanctions = new Set(
      this.sanctions
        .filter(
          (s) =>
            !s.revokedAt &&
            s.kind !== 'warning' &&
            (!s.endsAt || new Date(s.endsAt).getTime() > Date.now()),
        )
        .map((s) => s.playerId),
    );
    const mem = process.memoryUsage();
    return {
      totalUsers: profiles.length,
      activeUsers: profiles.filter((p) => p.status === 'active').length,
      activeMatches: games.filter((g) => g.status === 'active').length,
      completedMatches: games.filter((g) => g.status === 'completed').length,
      rankedMatches: games.filter((g) => g.rated).length,
      casualMatches: games.filter((g) => g.mode === 'public' && !g.rated).length,
      privateMatches: games.filter((g) => g.mode === 'private').length,
      pendingReports: this.reports.filter((r) => r.status === 'open' || r.status === 'reviewing')
        .length,
      openFairPlayFlags: this.flags.filter((f) => f.status === 'open').length,
      suspendedAccounts: activeSanctions.size,
      serverHealth: {
        status: 'ok',
        uptimeMs,
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        persistenceMode,
      },
      databaseMetrics: {
        totalGamesRows: games.length,
        totalMovesRows: games.reduce((acc, g) => acc + g.moves.length, 0),
        totalProfilesRows: profiles.length,
      },
      settings: this.settings,
    };
  }

  async searchAdminUsers(params: {
    query?: string;
    status?: string;
    limit?: number;
  }): Promise<AdminUserSummary[]> {
    const profiles = Array.from(
      (
        this.gameRepo as unknown as {
          profiles: Map<
            string,
            {
              id: string;
              handle: string;
              displayName: string;
              status: 'active' | 'disabled' | 'deleted';
              createdAt: string;
            }
          >;
        }
      ).profiles.values(),
    );
    const q = params.query?.trim().toLowerCase();
    return profiles
      .filter((p) => (params.status ? p.status === params.status : true))
      .filter((p) => (q ? p.handle.includes(q) || p.displayName.toLowerCase().includes(q) : true))
      .slice(0, params.limit ?? 50)
      .map((p) => {
        const activeSanction =
          this.sanctions.find(
            (s) =>
              s.playerId === p.id &&
              !s.revokedAt &&
              s.kind !== 'warning' &&
              (!s.endsAt || new Date(s.endsAt).getTime() > Date.now()),
          )?.kind ?? null;
        return {
          id: p.id,
          handle: p.handle,
          displayName: p.displayName,
          status: p.status,
          staffRole: this.staffRoles.get(p.id) ?? 'player',
          activeSanction,
          totalGames: 0,
          createdAt: p.createdAt,
        };
      });
  }

  async getAdminUserDetail(playerId: string): Promise<AdminUserDetailResponse | null> {
    const prof = await this.gameRepo.getProfileById(playerId);
    if (!prof) return null;
    const pub = await this.gameRepo.getPublicProfileByHandle(prof.handle);
    const hist = await this.gameRepo.getMatchHistory({ playerId, page: 1, limit: 15 });
    const activeSanction =
      this.sanctions.find(
        (s) =>
          s.playerId === playerId &&
          !s.revokedAt &&
          s.kind !== 'warning' &&
          (!s.endsAt || new Date(s.endsAt).getTime() > Date.now()),
      )?.kind ?? null;

    return {
      user: {
        id: prof.id,
        handle: prof.handle,
        displayName: prof.displayName,
        status: prof.status,
        staffRole: this.staffRoles.get(prof.id) ?? 'player',
        activeSanction,
        totalGames: pub?.stats.totalGames ?? hist.total,
        createdAt: prof.createdAt,
      },
      bio: prof.bio,
      ratings: pub?.ratings ?? [],
      sanctions: this.sanctions.filter((s) => s.playerId === playerId),
      recentMatches: hist.items,
      ratingHistory: pub?.ratingHistory ?? [],
      fairPlayFlags: this.flags.filter((f) => f.playerId === playerId),
    };
  }

  async issueSanction(params: {
    actorId: string;
    playerId: string;
    kind: SanctionKind;
    reason: string;
    endsAt?: string;
    reportId?: string;
  }): Promise<{ ok: true; sanctionId: string } | { ok: false; message: string }> {
    const prof = await this.gameRepo.getProfileById(params.playerId);
    if (!prof) return { ok: false, message: 'Target player not found.' };
    const id = randomUUID();
    this.sanctions.unshift({
      id,
      playerId: params.playerId,
      issuedBy: params.actorId,
      kind: params.kind,
      reason: params.reason,
      startsAt: new Date().toISOString(),
      endsAt: params.endsAt ?? null,
      revokedAt: null,
    });
    this.audits.unshift({
      id: randomUUID(),
      actorId: params.actorId,
      targetId: params.playerId,
      action: `issue_${params.kind}`,
      reason: params.reason,
      createdAt: new Date().toISOString(),
    });
    return { ok: true, sanctionId: id };
  }

  async revokeSanction(params: {
    actorId: string;
    sanctionId: string;
    reason: string;
  }): Promise<boolean> {
    const s = this.sanctions.find((item) => item.id === params.sanctionId && !item.revokedAt);
    if (!s) return false;
    const idx = this.sanctions.indexOf(s);
    this.sanctions[idx] = { ...s, revokedAt: new Date().toISOString() };
    this.audits.unshift({
      id: randomUUID(),
      actorId: params.actorId,
      targetId: s.playerId,
      action: `revoke_${s.kind}`,
      reason: params.reason,
      createdAt: new Date().toISOString(),
    });
    return true;
  }

  async getAdminMatches(params: {
    status?: string;
    flaggedOnly?: boolean;
    limit?: number;
  }): Promise<AdminMatchItem[]> {
    const games = Array.from(
      (
        this.gameRepo as unknown as {
          games: Map<
            string,
            {
              gameId: string;
              whiteProfile: { handle: string };
              blackProfile: { handle: string };
              mode: 'public' | 'private';
              category: 'bullet' | 'blitz' | 'rapid';
              rated: boolean;
              status: 'active' | 'completed' | 'aborted';
              result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
              termination: string | null;
              ply: number;
              startedAt: string;
              endedAt: string | null;
            }
          >;
        }
      ).games.values(),
    );
    return games
      .filter((g) => (params.status ? g.status === params.status : true))
      .map((g) => {
        const flagCount = this.flags.filter((f) => f.gameId === g.gameId).length;
        return {
          gameId: g.gameId,
          whiteHandle: g.whiteProfile.handle,
          blackHandle: g.blackProfile.handle,
          mode: g.mode,
          category: g.category,
          rated: g.rated,
          status: g.status,
          result: g.result,
          termination: g.termination,
          ply: g.ply,
          flagCount,
          startedAt: g.startedAt,
          endedAt: g.endedAt,
        };
      })
      .filter((g) => (params.flaggedOnly ? g.flagCount > 0 : true))
      .reverse()
      .slice(0, params.limit ?? 50);
  }

  async getAdminReports(params: { status?: string; limit?: number }): Promise<AdminReportItem[]> {
    const filtered = this.reports
      .filter((r) => (params.status ? r.status === params.status : true))
      .slice(0, params.limit ?? 50);
    const items: AdminReportItem[] = [];
    for (const r of filtered) {
      const rep = await this.gameRepo.getProfileById(r.reporterId);
      const tgt = await this.gameRepo.getProfileById(r.targetId);
      items.push({
        id: r.id,
        reporterHandle: rep?.handle ?? 'unknown',
        targetId: r.targetId,
        targetHandle: tgt?.handle ?? 'unknown',
        gameId: r.gameId,
        category: r.category,
        description: r.description,
        status: r.status,
        moderatorNotes: r.moderatorNotes,
        createdAt: r.createdAt,
        reviewedAt: r.reviewedAt,
      });
    }
    return items;
  }

  async resolveAdminReport(params: {
    actorId: string;
    reportId: string;
    input: ResolveReportInput;
  }): Promise<
    { ok: true; targetId?: string; sanctionKind?: SanctionKind } | { ok: false; message: string }
  > {
    const r = this.reports.find((item) => item.id === params.reportId);
    if (!r) return { ok: false, message: 'Report not found.' };
    r.status = params.input.status;
    r.moderatorNotes = params.input.moderatorNotes;
    r.reviewedAt = new Date().toISOString();
    this.audits.unshift({
      id: randomUUID(),
      actorId: params.actorId,
      targetId: r.targetId,
      action: `report_${params.input.status}`,
      reason: params.input.reason,
      createdAt: new Date().toISOString(),
    });
    if (params.input.sanction) {
      await this.issueSanction({
        actorId: params.actorId,
        playerId: r.targetId,
        kind: params.input.sanction.kind,
        reason: params.input.reason,
        endsAt: params.input.sanction.endsAt,
        reportId: r.id,
      });
    }
    return { ok: true, targetId: r.targetId, sanctionKind: params.input.sanction?.kind };
  }

  async getFairPlayFlags(params: { status?: string; limit?: number }): Promise<FairPlayFlagItem[]> {
    return this.flags
      .filter((f) => (params.status ? f.status === params.status : true))
      .slice(0, params.limit ?? 50);
  }

  async reviewFairPlayFlag(params: {
    actorId: string;
    flagId: string;
    status: 'reviewed' | 'dismissed';
    reason: string;
  }): Promise<boolean> {
    const f = this.flags.find((item) => item.id === params.flagId);
    if (!f) return false;
    const idx = this.flags.indexOf(f);
    this.flags[idx] = { ...f, status: params.status };
    this.audits.unshift({
      id: randomUUID(),
      actorId: params.actorId,
      targetId: f.playerId,
      action: `fair_play_${params.status}`,
      reason: params.reason,
      createdAt: new Date().toISOString(),
    });
    return true;
  }

  async getAdminAuditLog(limit = 50): Promise<AdminAuditItem[]> {
    const items: AdminAuditItem[] = [];
    for (const a of this.audits.slice(0, limit)) {
      const actor = await this.gameRepo.getProfileById(a.actorId);
      const target = a.targetId ? await this.gameRepo.getProfileById(a.targetId) : null;
      items.push({
        id: a.id,
        actorHandle: actor?.handle ?? 'system',
        targetHandle: target?.handle ?? null,
        action: a.action,
        reason: a.reason,
        createdAt: a.createdAt,
      });
    }
    return items;
  }
}

/**
 * PostgreSQL-backed Admin/Moderation/FairPlay repository sharing the backend `pg.Pool`.
 */
export class PostgresAdminRepository implements AdminRepository {
  constructor(private readonly pool: Pool) {}

  private async withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await fn(client);
      await client.query('COMMIT');
      return res;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async getStaffRole(playerId: string): Promise<StaffRole> {
    const res = await this.pool.query<{ role: 'moderator' | 'admin' }>(
      `select role from chess_private.staff_roles where player_id = $1`,
      [playerId],
    );
    if (res.rows.some((r) => r.role === 'admin')) return 'admin';
    if (res.rows.some((r) => r.role === 'moderator')) return 'moderator';
    return 'player';
  }

  async grantStaffRole(
    playerId: string,
    role: 'moderator' | 'admin',
    grantedBy: string,
  ): Promise<void> {
    await this.withTx(async (client) => {
      await client.query(
        `insert into chess_private.staff_roles (player_id, role, granted_by)
         values ($1, $2, $3) on conflict (player_id, role) do nothing`,
        [playerId, role, grantedBy],
      );
      await client.query(
        `insert into chess_private.moderation_audit (actor_id, target_id, action, reason)
         values ($1, $2, $3, $4)`,
        [grantedBy, playerId, `grant_${role}`, `Assigned ${role} role`],
      );
    });
  }

  async getSystemSettings(): Promise<SystemSettingsState> {
    const res = await this.pool.query<{ key: string; value: unknown; updated_at: Date }>(
      `select key, value, updated_at from chess_private.system_settings`,
    );
    const map = new Map<string, unknown>();
    let latest = new Date(0);
    for (const r of res.rows) {
      map.set(r.key, r.value);
      if (r.updated_at > latest) latest = r.updated_at;
    }
    return {
      maintenanceMode: Boolean(map.get('maintenance_mode') ?? false),
      registrationEnabled: Boolean(map.get('registration_enabled') ?? true),
      maxActiveGames: Number(map.get('max_active_games') ?? 20),
      enabledPresets: Array.isArray(map.get('enabled_queues'))
        ? (map.get('enabled_queues') as TimeControlPresetId[])
        : ['rapid_10_0'],
      rankedEnabled: Boolean(map.get('ranked_enabled') ?? false),
      updatedAt: latest.getTime() > 0 ? latest.toISOString() : new Date().toISOString(),
    };
  }

  async updateSystemSettings(
    actorId: string,
    input: SystemSettingsUpdateInput,
  ): Promise<SystemSettingsState> {
    await this.withTx(async (client) => {
      const updates: Array<[string, unknown]> = [];
      if (input.maintenanceMode !== undefined)
        updates.push(['maintenance_mode', input.maintenanceMode]);
      if (input.registrationEnabled !== undefined)
        updates.push(['registration_enabled', input.registrationEnabled]);
      if (input.maxActiveGames !== undefined)
        updates.push(['max_active_games', input.maxActiveGames]);
      if (input.enabledPresets !== undefined)
        updates.push(['enabled_queues', input.enabledPresets]);
      if (input.rankedEnabled !== undefined) updates.push(['ranked_enabled', input.rankedEnabled]);

      for (const [k, v] of updates) {
        await client.query(
          `insert into chess_private.system_settings (key, value, updated_by, updated_at)
           values ($1, $2::jsonb, $3, now())
           on conflict (key) do update
           set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
          [k, JSON.stringify(v), actorId],
        );
      }

      await client.query(
        `insert into chess_private.moderation_audit (actor_id, action, reason)
         values ($1, 'update_system_settings', $2)`,
        [actorId, input.reason],
      );
    });
    return this.getSystemSettings();
  }

  async createReport(params: {
    reporterId: string;
    targetHandle: string;
    gameId?: string;
    category: ReportCategory;
    description: string;
  }): Promise<
    | { ok: true; reportId: string }
    | { ok: false; code: 'VALIDATION_ERROR' | 'RATE_LIMITED'; message: string }
  > {
    const tgtRes = await this.pool.query<{ id: string }>(
      `select id from chess_private.profiles where handle = $1`,
      [params.targetHandle.toLowerCase()],
    );
    const targetId = tgtRes.rows[0]?.id;
    if (!targetId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Target player not found.' };
    }
    if (targetId === params.reporterId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'You cannot report yourself.' };
    }

    const dupRes = await this.pool.query<{ id: string }>(
      `select id from chess_private.reports
       where reporter_id = $1 and target_id = $2
         and ($3::uuid is null or game_id = $3::uuid)
         and created_at > now() - interval '24 hours'
       limit 1`,
      [params.reporterId, targetId, params.gameId ?? null],
    );
    if (dupRes.rows[0]) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'You have already submitted a report for this player/match recently.',
      };
    }

    const ins = await this.pool.query<{ id: string }>(
      `insert into chess_private.reports (reporter_id, target_id, game_id, category, description)
       values ($1, $2, $3, $4, $5)
       returning id`,
      [params.reporterId, targetId, params.gameId ?? null, params.category, params.description],
    );
    return { ok: true, reportId: ins.rows[0]!.id };
  }

  async recordFairPlayFlag(params: {
    playerId: string;
    gameId: string | null;
    indicator: FairPlayIndicator;
    severity: 'low' | 'medium' | 'high';
    details: Record<string, unknown>;
  }): Promise<void> {
    await this.pool.query(
      `insert into chess_private.fair_play_flags (player_id, game_id, indicator, severity, details)
       values ($1, $2, $3, $4, $5::jsonb)`,
      [
        params.playerId,
        params.gameId,
        params.indicator,
        params.severity,
        JSON.stringify(params.details),
      ],
    );
  }

  async getAdminOverview(
    uptimeMs: number,
    persistenceMode: 'memory' | 'postgres',
  ): Promise<AdminOverviewResponse> {
    const [counts, settings] = await Promise.all([
      this.pool.query<{
        total_users: string;
        active_users: string;
        active_matches: string;
        completed_matches: string;
        ranked_matches: string;
        casual_matches: string;
        private_matches: string;
        pending_reports: string;
        open_flags: string;
        suspended_accounts: string;
        total_games: string;
        total_moves: string;
      }>(
        `select
           (select count(*) from chess_private.profiles)::text as total_users,
           (select count(*) from chess_private.profiles where status = 'active')::text as active_users,
           (select count(*) from chess_private.games where status = 'active')::text as active_matches,
           (select count(*) from chess_private.games where status = 'completed')::text as completed_matches,
           (select count(*) from chess_private.games where rated = true)::text as ranked_matches,
           (select count(*) from chess_private.games where mode = 'public' and rated = false)::text as casual_matches,
           (select count(*) from chess_private.games where mode = 'private')::text as private_matches,
           (select count(*) from chess_private.reports where status in ('open', 'reviewing'))::text as pending_reports,
           (select count(*) from chess_private.fair_play_flags where status = 'open')::text as open_flags,
           (select count(distinct player_id) from chess_private.sanctions
            where kind in ('online_suspension', 'account_ban')
              and revoked_at is null
              and (ends_at is null or ends_at > now()))::text as suspended_accounts,
           (select count(*) from chess_private.games)::text as total_games,
           (select count(*) from chess_private.game_moves)::text as total_moves`,
      ),
      this.getSystemSettings(),
    ]);
    const c = counts.rows[0]!;
    const mem = process.memoryUsage();
    return {
      totalUsers: Number.parseInt(c.total_users, 10),
      activeUsers: Number.parseInt(c.active_users, 10),
      activeMatches: Number.parseInt(c.active_matches, 10),
      completedMatches: Number.parseInt(c.completed_matches, 10),
      rankedMatches: Number.parseInt(c.ranked_matches, 10),
      casualMatches: Number.parseInt(c.casual_matches, 10),
      privateMatches: Number.parseInt(c.private_matches, 10),
      pendingReports: Number.parseInt(c.pending_reports, 10),
      openFairPlayFlags: Number.parseInt(c.open_flags, 10),
      suspendedAccounts: Number.parseInt(c.suspended_accounts, 10),
      serverHealth: {
        status: 'ok',
        uptimeMs,
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        persistenceMode,
      },
      databaseMetrics: {
        totalGamesRows: Number.parseInt(c.total_games, 10),
        totalMovesRows: Number.parseInt(c.total_moves, 10),
        totalProfilesRows: Number.parseInt(c.total_users, 10),
      },
      settings,
    };
  }

  async searchAdminUsers(params: {
    query?: string;
    status?: string;
    limit?: number;
  }): Promise<AdminUserSummary[]> {
    const q = params.query?.trim() ? `%${params.query.trim().toLowerCase()}%` : null;
    const res = await this.pool.query<{
      id: string;
      handle: string;
      display_name: string;
      status: 'active' | 'disabled' | 'deleted';
      staff_role: StaffRole;
      active_sanction: SanctionKind | null;
      total_games: string;
      created_at: Date;
    }>(
      `select p.id, p.handle, p.display_name, p.status, p.created_at,
              coalesce((select sr.role from chess_private.staff_roles sr where sr.player_id = p.id order by case when sr.role = 'admin' then 1 else 2 end limit 1), 'player') as staff_role,
              (select s.kind from chess_private.sanctions s
               where s.player_id = p.id and s.kind in ('online_suspension', 'account_ban')
                 and s.revoked_at is null and (s.ends_at is null or s.ends_at > now())
               order by s.starts_at desc limit 1) as active_sanction,
              (select count(*) from chess_private.games g where g.white_id = p.id or g.black_id = p.id)::text as total_games
       from chess_private.profiles p
       where ($1::text is null or p.handle like $1 or lower(p.display_name) like $1)
         and ($2::text is null or p.status = $2)
       order by p.created_at desc
       limit $3`,
      [q, params.status ?? null, params.limit ?? 50],
    );
    return res.rows.map((r) => ({
      id: r.id,
      handle: r.handle,
      displayName: r.display_name,
      status: r.status,
      staffRole: r.staff_role,
      activeSanction: r.active_sanction,
      totalGames: Number.parseInt(r.total_games, 10),
      createdAt: r.created_at.toISOString(),
    }));
  }

  async getAdminUserDetail(playerId: string): Promise<AdminUserDetailResponse | null> {
    const [uRes, sRes, fRes] = await Promise.all([
      this.pool.query<{
        id: string;
        handle: string;
        display_name: string;
        bio: string;
        status: 'active' | 'disabled' | 'deleted';
        created_at: Date;
        staff_role: StaffRole;
      }>(
        `select p.id, p.handle, p.display_name, p.bio, p.status, p.created_at,
                coalesce((select sr.role from chess_private.staff_roles sr where sr.player_id = p.id order by case when sr.role = 'admin' then 1 else 2 end limit 1), 'player') as staff_role
         from chess_private.profiles p where p.id = $1`,
        [playerId],
      ),
      this.pool.query<{
        id: string;
        player_id: string;
        kind: SanctionKind;
        reason: string;
        starts_at: Date;
        ends_at: Date | null;
        revoked_at: Date | null;
      }>(
        `select id, player_id, kind, reason, starts_at, ends_at, revoked_at
         from chess_private.sanctions where player_id = $1 order by starts_at desc limit 25`,
        [playerId],
      ),
      this.pool.query<{
        id: string;
        player_id: string;
        game_id: string | null;
        indicator: FairPlayIndicator;
        severity: 'low' | 'medium' | 'high';
        details: Record<string, unknown>;
        status: 'open' | 'reviewed' | 'dismissed';
        created_at: Date;
      }>(
        `select id, player_id, game_id, indicator, severity, details, status, created_at
         from chess_private.fair_play_flags where player_id = $1 order by created_at desc limit 25`,
        [playerId],
      ),
    ]);
    const u = uRes.rows[0];
    if (!u) return null;

    const sanctions: AdminSanctionItem[] = sRes.rows.map((s) => ({
      id: s.id,
      playerId: s.player_id,
      kind: s.kind,
      reason: s.reason,
      startsAt: s.starts_at.toISOString(),
      endsAt: s.ends_at ? s.ends_at.toISOString() : null,
      revokedAt: s.revoked_at ? s.revoked_at.toISOString() : null,
    }));
    const activeSanction =
      sanctions.find(
        (s) =>
          !s.revokedAt &&
          s.kind !== 'warning' &&
          (!s.endsAt || new Date(s.endsAt).getTime() > Date.now()),
      )?.kind ?? null;

    return {
      user: {
        id: u.id,
        handle: u.handle,
        displayName: u.display_name,
        status: u.status,
        staffRole: u.staff_role,
        activeSanction,
        totalGames: 0,
        createdAt: u.created_at.toISOString(),
      },
      bio: u.bio,
      ratings: [],
      sanctions,
      recentMatches: [],
      ratingHistory: [],
      fairPlayFlags: fRes.rows.map((f) => ({
        id: f.id,
        playerId: f.player_id,
        playerHandle: u.handle,
        gameId: f.game_id,
        indicator: f.indicator,
        severity: f.severity,
        details: f.details,
        status: f.status,
        createdAt: f.created_at.toISOString(),
      })),
    };
  }

  async issueSanction(params: {
    actorId: string;
    playerId: string;
    kind: SanctionKind;
    reason: string;
    endsAt?: string;
    reportId?: string;
  }): Promise<{ ok: true; sanctionId: string } | { ok: false; message: string }> {
    return this.withTx(async (client) => {
      const prof = await client.query<{ id: string }>(
        `select id from chess_private.profiles where id = $1`,
        [params.playerId],
      );
      if (!prof.rows[0]) return { ok: false, message: 'Target player not found.' };

      const sRes = await client.query<{ id: string }>(
        `insert into chess_private.sanctions (player_id, issued_by, report_id, kind, reason, ends_at)
         values ($1, $2, $3, $4, $5, $6)
         returning id`,
        [
          params.playerId,
          params.actorId,
          params.reportId ?? null,
          params.kind,
          params.reason,
          params.endsAt ?? null,
        ],
      );
      const sanctionId = sRes.rows[0]!.id;

      await client.query(
        `insert into chess_private.moderation_audit (actor_id, target_id, report_id, sanction_id, action, reason)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          params.actorId,
          params.playerId,
          params.reportId ?? null,
          sanctionId,
          `issue_${params.kind}`,
          params.reason,
        ],
      );
      return { ok: true, sanctionId };
    });
  }

  async revokeSanction(params: {
    actorId: string;
    sanctionId: string;
    reason: string;
  }): Promise<boolean> {
    return this.withTx(async (client) => {
      const upd = await client.query<{ player_id: string; kind: string }>(
        `update chess_private.sanctions
         set revoked_at = now(), revoked_by = $2
         where id = $1 and revoked_at is null
         returning player_id, kind`,
        [params.sanctionId, params.actorId],
      );
      const row = upd.rows[0];
      if (!row) return false;
      await client.query(
        `insert into chess_private.moderation_audit (actor_id, target_id, sanction_id, action, reason)
         values ($1, $2, $3, $4, $5)`,
        [params.actorId, row.player_id, params.sanctionId, `revoke_${row.kind}`, params.reason],
      );
      return true;
    });
  }

  async getAdminMatches(params: {
    status?: string;
    flaggedOnly?: boolean;
    limit?: number;
  }): Promise<AdminMatchItem[]> {
    const res = await this.pool.query<{
      id: string;
      w_handle: string;
      b_handle: string;
      mode: 'public' | 'private';
      category: 'bullet' | 'blitz' | 'rapid';
      rated: boolean;
      status: 'active' | 'completed' | 'aborted';
      result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
      termination: string | null;
      ply: number;
      flag_count: string;
      started_at: Date;
      ended_at: Date | null;
    }>(
      `select g.id, pw.handle as w_handle, pb.handle as b_handle, g.mode, g.category, g.rated,
              g.status, g.result, g.termination, g.ply, g.started_at, g.ended_at,
              (select count(*) from chess_private.fair_play_flags f where f.game_id = g.id)::text as flag_count
       from chess_private.games g
       join chess_private.profiles pw on pw.id = g.white_id
       join chess_private.profiles pb on pb.id = g.black_id
       where ($1::text is null or g.status::text = $1)
         and ($2::boolean is not true or exists (select 1 from chess_private.fair_play_flags f where f.game_id = g.id))
       order by g.started_at desc
       limit $3`,
      [params.status ?? null, params.flaggedOnly ?? false, params.limit ?? 50],
    );
    return res.rows.map((r) => ({
      gameId: r.id,
      whiteHandle: r.w_handle,
      blackHandle: r.b_handle,
      mode: r.mode,
      category: r.category,
      rated: r.rated,
      status: r.status,
      result: r.result,
      termination: r.termination,
      ply: r.ply,
      flagCount: Number.parseInt(r.flag_count, 10),
      startedAt: r.started_at.toISOString(),
      endedAt: r.ended_at ? r.ended_at.toISOString() : null,
    }));
  }

  async getAdminReports(params: { status?: string; limit?: number }): Promise<AdminReportItem[]> {
    const res = await this.pool.query<{
      id: string;
      reporter_handle: string;
      target_id: string;
      target_handle: string;
      game_id: string | null;
      category: string;
      description: string;
      status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
      moderator_notes: string;
      created_at: Date;
      reviewed_at: Date | null;
    }>(
      `select r.id, pr.handle as reporter_handle, r.target_id, pt.handle as target_handle,
              r.game_id, r.category, r.description, r.status, r.moderator_notes, r.created_at, r.reviewed_at
       from chess_private.reports r
       join chess_private.profiles pr on pr.id = r.reporter_id
       join chess_private.profiles pt on pt.id = r.target_id
       where ($1::text is null or r.status::text = $1)
       order by r.created_at desc
       limit $2`,
      [params.status ?? null, params.limit ?? 50],
    );
    return res.rows.map((r) => ({
      id: r.id,
      reporterHandle: r.reporter_handle,
      targetId: r.target_id,
      targetHandle: r.target_handle,
      gameId: r.game_id,
      category: r.category,
      description: r.description,
      status: r.status,
      moderatorNotes: r.moderator_notes,
      createdAt: r.created_at.toISOString(),
      reviewedAt: r.reviewed_at ? r.reviewed_at.toISOString() : null,
    }));
  }

  async resolveAdminReport(params: {
    actorId: string;
    reportId: string;
    input: ResolveReportInput;
  }): Promise<
    { ok: true; targetId?: string; sanctionKind?: SanctionKind } | { ok: false; message: string }
  > {
    return this.withTx(async (client) => {
      const upd = await client.query<{ id: string; target_id: string }>(
        `update chess_private.reports
         set status = $2::chess_private.report_status,
             moderator_notes = $3,
             assigned_to = $4,
             reviewed_at = now()
         where id = $1
         returning id, target_id`,
        [params.reportId, params.input.status, params.input.moderatorNotes, params.actorId],
      );
      const row = upd.rows[0];
      if (!row) return { ok: false, message: 'Report not found.' };

      await client.query(
        `insert into chess_private.moderation_audit (actor_id, target_id, report_id, action, reason)
         values ($1, $2, $3, $4, $5)`,
        [
          params.actorId,
          row.target_id,
          params.reportId,
          `report_${params.input.status}`,
          params.input.reason,
        ],
      );

      if (params.input.sanction) {
        const sRes = await client.query<{ id: string }>(
          `insert into chess_private.sanctions (player_id, issued_by, report_id, kind, reason, ends_at)
           values ($1, $2, $3, $4, $5, $6)
           returning id`,
          [
            row.target_id,
            params.actorId,
            params.reportId,
            params.input.sanction.kind,
            params.input.reason,
            params.input.sanction.endsAt ?? null,
          ],
        );
        await client.query(
          `insert into chess_private.moderation_audit (actor_id, target_id, report_id, sanction_id, action, reason)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            params.actorId,
            row.target_id,
            params.reportId,
            sRes.rows[0]!.id,
            `issue_${params.input.sanction.kind}`,
            params.input.reason,
          ],
        );
      }

      return { ok: true, targetId: row.target_id, sanctionKind: params.input.sanction?.kind };
    });
  }

  async getFairPlayFlags(params: { status?: string; limit?: number }): Promise<FairPlayFlagItem[]> {
    const res = await this.pool.query<{
      id: string;
      player_id: string;
      handle: string;
      game_id: string | null;
      indicator: FairPlayIndicator;
      severity: 'low' | 'medium' | 'high';
      details: Record<string, unknown>;
      status: 'open' | 'reviewed' | 'dismissed';
      created_at: Date;
    }>(
      `select f.id, f.player_id, p.handle, f.game_id, f.indicator, f.severity, f.details, f.status, f.created_at
       from chess_private.fair_play_flags f
       join chess_private.profiles p on p.id = f.player_id
       where ($1::text is null or f.status = $1)
       order by f.created_at desc
       limit $2`,
      [params.status ?? null, params.limit ?? 50],
    );
    return res.rows.map((f) => ({
      id: f.id,
      playerId: f.player_id,
      playerHandle: f.handle,
      gameId: f.game_id,
      indicator: f.indicator,
      severity: f.severity,
      details: f.details,
      status: f.status,
      createdAt: f.created_at.toISOString(),
    }));
  }

  async reviewFairPlayFlag(params: {
    actorId: string;
    flagId: string;
    status: 'reviewed' | 'dismissed';
    reason: string;
  }): Promise<boolean> {
    return this.withTx(async (client) => {
      const upd = await client.query<{ player_id: string }>(
        `update chess_private.fair_play_flags
         set status = $2, reviewed_by = $3, reviewed_at = now()
         where id = $1
         returning player_id`,
        [params.flagId, params.status, params.actorId],
      );
      const row = upd.rows[0];
      if (!row) return false;
      await client.query(
        `insert into chess_private.moderation_audit (actor_id, target_id, action, reason)
         values ($1, $2, $3, $4)`,
        [params.actorId, row.player_id, `fair_play_${params.status}`, params.reason],
      );
      return true;
    });
  }

  async getAdminAuditLog(limit = 50): Promise<AdminAuditItem[]> {
    const res = await this.pool.query<{
      id: string;
      actor_handle: string;
      target_handle: string | null;
      action: string;
      reason: string;
      created_at: Date;
    }>(
      `select a.id, pa.handle as actor_handle, pt.handle as target_handle, a.action, a.reason, a.created_at
       from chess_private.moderation_audit a
       join chess_private.profiles pa on pa.id = a.actor_id
       left join chess_private.profiles pt on pt.id = a.target_id
       order by a.created_at desc
       limit $1`,
      [limit],
    );
    return res.rows.map((r) => ({
      id: r.id,
      actorHandle: r.actor_handle,
      targetHandle: r.target_handle,
      action: r.action,
      reason: r.reason,
      createdAt: r.created_at.toISOString(),
    }));
  }
}

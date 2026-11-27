import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import {
  TIME_CONTROL_PRESETS,
  type CategoryRatingSummary,
  type ColorPreference,
  type CommandAck,
  type GameSnapshot,
  type InvitationMetadata,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type MatchHistoryItem,
  type MatchHistoryResponse,
  type ProfileUpdateInput,
  type PublicProfileResponse,
  type RatingCategory,
  type RatingChanges,
  type RatingHistoryPoint,
  type SnapshotMove,
  type StaffRole,
  type TimeControlPresetId,
} from '@chessmuse/contracts';
import {
  computeMatchRatingUpdates,
  getRankingTier,
  INITIAL_RATING,
  isEligibleForRatedUpdate,
  STANDARD_START_FEN,
} from '@chessmuse/chess-domain';

export interface PlayerProfileRecord {
  readonly id: string;
  readonly authUserId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string;
  readonly createdAt: string;
  readonly status: 'active' | 'disabled' | 'deleted';
  readonly staffRole?: StaffRole;
}

export interface StoredGameRecord {
  readonly gameId: string;
  readonly whiteId: string;
  readonly blackId: string;
  readonly mode: 'public' | 'private';
  readonly category: RatingCategory;
  readonly rated: boolean;
  readonly status: 'active' | 'completed' | 'aborted';
  readonly initialFen: string;
  readonly currentFen: string;
  readonly ply: number;
  readonly version: number;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly activeColor: 'w' | 'b' | null;
  readonly clockAnchorMs: number | null;
  readonly pendingDrawBy: string | null;
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
  readonly termination: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly moves: readonly SnapshotMove[];
  readonly whiteProfile: PlayerProfileRecord;
  readonly blackProfile: PlayerProfileRecord;
  readonly ratingChanges?: RatingChanges;
}

export interface StoredCommandRecord {
  readonly gameId: string;
  readonly commandId: string;
  readonly actorId: string | null;
  readonly commandType: string;
  readonly requestHash: string;
  readonly outcome: 'accepted' | 'rejected';
  readonly response: CommandAck;
}

export interface CreateGameParams {
  readonly whiteId: string;
  readonly blackId: string;
  readonly mode: 'public' | 'private';
  readonly category: RatingCategory;
  readonly rated: boolean;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly clockAnchorMs: number;
}

export interface GameMutationPatch {
  readonly currentFen: string;
  readonly ply: number;
  readonly version: number;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly activeColor: 'w' | 'b' | null;
  readonly clockAnchorMs: number | null;
  readonly pendingDrawBy: string | null;
  readonly status: 'active' | 'completed' | 'aborted';
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
  readonly termination: string | null;
  readonly appendedMove?: SnapshotMove & { readonly playerId: string };
}

export function hashCommandPayload(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sanitizeHandle(raw: string, fallbackSuffix: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (/^[a-z0-9_]{3,24}$/.test(cleaned)) return cleaned;
  const base = cleaned.slice(0, 14) || 'player';
  return `${base}_${fallbackSuffix}`.slice(0, 24);
}

export function toGameSnapshot(game: StoredGameRecord, serverTimeMs: number): GameSnapshot {
  return {
    gameId: game.gameId,
    version: game.version,
    ply: game.ply,
    mode: game.mode,
    category: game.category,
    rated: game.rated,
    status: game.status,
    white: {
      id: game.whiteProfile.id,
      handle: game.whiteProfile.handle,
      displayName: game.whiteProfile.displayName,
    },
    black: {
      id: game.blackProfile.id,
      handle: game.blackProfile.handle,
      displayName: game.blackProfile.displayName,
    },
    initialFen: game.initialFen,
    currentFen: game.currentFen,
    moves: [...game.moves],
    baseMs: game.baseMs,
    incrementMs: game.incrementMs,
    whiteMs: game.whiteMs,
    blackMs: game.blackMs,
    activeColor: game.activeColor,
    serverTimeMs,
    clockAnchorMs: game.clockAnchorMs,
    pendingDrawBy: game.pendingDrawBy,
    result: game.result,
    termination: game.termination,
    ratingChanges: game.ratingChanges,
  };
}

export interface HistoryQueryParams {
  readonly playerId: string;
  readonly mode?: 'public' | 'private';
  readonly rated?: boolean;
  readonly resultFilter?: 'win' | 'loss' | 'draw';
  readonly category?: RatingCategory;
  readonly page: number;
  readonly limit: number;
}

export interface GameRepository {
  readonly mode: 'postgres' | 'memory';
  warmUp(): Promise<void>;
  getOrCreateProfileByAuth(params: {
    authUserId: string;
    handleHint: string;
    displayName: string;
  }): Promise<PlayerProfileRecord>;
  getProfileById(playerId: string): Promise<PlayerProfileRecord | null>;
  isPlayerSuspended(playerId: string): Promise<boolean>;
  getActiveSeatForPlayer(playerId: string): Promise<{ gameId: string; color: 'w' | 'b' } | null>;
  countActiveGames(): Promise<number>;
  getPlayerRating(playerId: string, category: RatingCategory): Promise<number>;
  createGameWithSeats(params: CreateGameParams): Promise<StoredGameRecord>;
  getGame(gameId: string): Promise<StoredGameRecord | null>;
  runGameCommand(params: {
    gameId: string;
    commandId: string;
    actorId: string | null;
    commandType: string;
    requestHash: string;
    expectedVersion: number | null;
    apply: (game: StoredGameRecord) =>
      | { ok: true; patch: GameMutationPatch }
      | {
          ok: false;
          code:
            | 'ILLEGAL_MOVE'
            | 'NOT_YOUR_TURN'
            | 'STALE_VERSION'
            | 'GAME_ENDED'
            | 'NOT_STARTED'
            | 'INVALID_CLAIM'
            | 'NOT_AUTHORIZED'
            | 'VALIDATION_ERROR';
          message: string;
        };
  }): Promise<CommandAck>;
  abortAllActiveGamesOnStartup(): Promise<number>;

  // Gate G4: Invitations
  createInvitation(params: {
    creatorId: string;
    presetId: TimeControlPresetId;
    colorPreference: ColorPreference;
    ttlMs?: number;
  }): Promise<{ invitationId: string; token: string; metadata: InvitationMetadata }>;
  getInvitationByToken(token: string): Promise<InvitationMetadata | null>;
  revokeInvitation(invitationId: string, actorId: string): Promise<boolean>;
  redeemInvitation(params: {
    token: string;
    redeemerId: string;
    clockAnchorMs: number;
    randomFn?: () => number;
  }): Promise<
    | { ok: true; game: StoredGameRecord; invitationId: string }
    | { ok: false; code: 'NOT_AUTHORIZED' | 'VALIDATION_ERROR'; message: string }
  >;

  // Gate G4: Profiles, Leaderboards, History & Replay
  getPublicProfileByHandle(handle: string): Promise<PublicProfileResponse | null>;
  updateOwnProfile(
    playerId: string,
    input: ProfileUpdateInput,
  ): Promise<PlayerProfileRecord | null>;
  getLeaderboard(params: {
    category: RatingCategory;
    search?: string;
    page: number;
    limit: number;
    viewerId?: string;
  }): Promise<LeaderboardResponse>;
  getMatchHistory(params: HistoryQueryParams): Promise<MatchHistoryResponse>;
  getGameReplay(gameId: string, viewerId?: string): Promise<GameSnapshot | null>;
  close(): Promise<void>;
}

interface StoredInvitation {
  readonly id: string;
  readonly creatorId: string;
  readonly tokenHash: string;
  readonly category: RatingCategory;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly colorPreference: ColorPreference;
  status: 'open' | 'consumed' | 'cancelled' | 'expired';
  readonly createdAtMs: number;
  readonly expiresAtMs: number;
  redeemedBy: string | null;
  redeemedAtMs: number | null;
  gameId: string | null;
}

interface StoredRatingRow {
  rating: number;
  gamesPlayed: number;
  version: number;
  highestRating: number;
}

interface StoredRatingEvent {
  readonly gameId: string;
  readonly playerId: string;
  readonly category: RatingCategory;
  readonly ratingBefore: number;
  readonly ratingAfter: number;
  readonly delta: number;
  readonly createdAt: string;
}

/**
 * In-memory authoritative repository implementing all G3/G4 invariants for local/isolated tests.
 */
export class InMemoryGameRepository implements GameRepository {
  readonly mode = 'memory' as const;
  private readonly profiles = new Map<string, PlayerProfileRecord>();
  private readonly authToProfileId = new Map<string, string>();
  private readonly handleToProfileId = new Map<string, string>();
  private readonly games = new Map<string, StoredGameRecord>();
  private readonly seats = new Map<string, { gameId: string; color: 'w' | 'b' }>();
  private readonly commands = new Map<string, StoredCommandRecord>();
  private readonly invitations = new Map<string, StoredInvitation>();
  private readonly tokenHashToInviteId = new Map<string, string>();
  private readonly ratings = new Map<string, StoredRatingRow>();
  private readonly ratingEvents: StoredRatingEvent[] = [];

  async warmUp(): Promise<void> {}

  async getOrCreateProfileByAuth(params: {
    authUserId: string;
    handleHint: string;
    displayName: string;
  }): Promise<PlayerProfileRecord> {
    const existingId = this.authToProfileId.get(params.authUserId);
    if (existingId) {
      const found = this.profiles.get(existingId);
      if (found) return found;
    }

    const id = randomUUID();
    let handle = sanitizeHandle(params.handleHint, id.slice(0, 6));
    if (this.handleToProfileId.has(handle)) {
      handle = sanitizeHandle(`${handle.slice(0, 16)}_${id.slice(0, 6)}`, id.slice(0, 6));
    }

    const profile: PlayerProfileRecord = {
      id,
      authUserId: params.authUserId,
      handle,
      displayName: params.displayName.slice(0, 50) || handle,
      bio: '',
      createdAt: new Date().toISOString(),
      status: 'active',
    };
    this.profiles.set(id, profile);
    this.authToProfileId.set(params.authUserId, id);
    this.handleToProfileId.set(handle, id);
    return profile;
  }

  async getProfileById(playerId: string): Promise<PlayerProfileRecord | null> {
    return this.profiles.get(playerId) ?? null;
  }

  async isPlayerSuspended(_playerId: string): Promise<boolean> {
    return false;
  }

  async getActiveSeatForPlayer(
    playerId: string,
  ): Promise<{ gameId: string; color: 'w' | 'b' } | null> {
    return this.seats.get(playerId) ?? null;
  }

  async countActiveGames(): Promise<number> {
    let count = 0;
    for (const g of this.games.values()) {
      if (g.status === 'active') count += 1;
    }
    return count;
  }

  async getPlayerRating(playerId: string, category: RatingCategory): Promise<number> {
    return this.ratings.get(`${playerId}:${category}`)?.rating ?? INITIAL_RATING;
  }

  async createGameWithSeats(params: CreateGameParams): Promise<StoredGameRecord> {
    if (params.whiteId === params.blackId) throw new Error('SELF_MATCH_FORBIDDEN');
    if (this.seats.has(params.whiteId) || this.seats.has(params.blackId)) {
      throw new Error('PLAYER_ALREADY_SEATED');
    }
    const whiteProfile = this.profiles.get(params.whiteId);
    const blackProfile = this.profiles.get(params.blackId);
    if (!whiteProfile || !blackProfile) throw new Error('PLAYER_NOT_FOUND');

    const gameId = randomUUID();
    const game: StoredGameRecord = {
      gameId,
      whiteId: params.whiteId,
      blackId: params.blackId,
      mode: params.mode,
      category: params.category,
      rated: params.rated,
      status: 'active',
      initialFen: STANDARD_START_FEN,
      currentFen: STANDARD_START_FEN,
      ply: 0,
      version: 0,
      baseMs: params.baseMs,
      incrementMs: params.incrementMs,
      whiteMs: params.baseMs,
      blackMs: params.baseMs,
      activeColor: 'w',
      clockAnchorMs: params.clockAnchorMs,
      pendingDrawBy: null,
      result: null,
      termination: null,
      startedAt: new Date().toISOString(),
      endedAt: null,
      moves: [],
      whiteProfile,
      blackProfile,
    };

    this.games.set(gameId, game);
    this.seats.set(params.whiteId, { gameId, color: 'w' });
    this.seats.set(params.blackId, { gameId, color: 'b' });
    return game;
  }

  async getGame(gameId: string): Promise<StoredGameRecord | null> {
    return this.games.get(gameId) ?? null;
  }

  async runGameCommand(params: {
    gameId: string;
    commandId: string;
    actorId: string | null;
    commandType: string;
    requestHash: string;
    expectedVersion: number | null;
    apply: (game: StoredGameRecord) =>
      | { ok: true; patch: GameMutationPatch }
      | {
          ok: false;
          code:
            | 'ILLEGAL_MOVE'
            | 'NOT_YOUR_TURN'
            | 'STALE_VERSION'
            | 'GAME_ENDED'
            | 'NOT_STARTED'
            | 'INVALID_CLAIM'
            | 'NOT_AUTHORIZED'
            | 'VALIDATION_ERROR';
          message: string;
        };
  }): Promise<CommandAck> {
    const cmdKey = `${params.gameId}:${params.commandId}`;
    const existing = this.commands.get(cmdKey);
    if (existing) {
      if (
        existing.actorId !== params.actorId ||
        existing.commandType !== params.commandType ||
        existing.requestHash !== params.requestHash
      ) {
        return {
          ok: false,
          commandId: params.commandId,
          code: 'VALIDATION_ERROR',
          message: 'Command ID reused with mismatched payload or actor.',
        };
      }
      return existing.response;
    }

    const game = this.games.get(params.gameId);
    if (!game) {
      return {
        ok: false,
        commandId: params.commandId,
        code: 'NOT_AUTHORIZED',
        message: 'Game not found or access denied.',
      };
    }

    const outcome = params.apply(game);
    if (!outcome.ok) {
      const ack: CommandAck = {
        ok: false,
        commandId: params.commandId,
        code: outcome.code,
        message: outcome.message,
        snapshot: toGameSnapshot(game, Date.now()),
      };
      if (params.actorId !== null) {
        this.commands.set(cmdKey, {
          gameId: params.gameId,
          commandId: params.commandId,
          actorId: params.actorId,
          commandType: params.commandType,
          requestHash: params.requestHash,
          outcome: 'rejected',
          response: ack,
        });
      }
      return ack;
    }

    const { patch } = outcome;
    const nextMoves = patch.appendedMove
      ? [
          ...game.moves,
          {
            ply: patch.appendedMove.ply,
            uci: patch.appendedMove.uci,
            san: patch.appendedMove.san,
            fenAfter: patch.appendedMove.fenAfter,
            whiteMs: patch.appendedMove.whiteMs,
            blackMs: patch.appendedMove.blackMs,
          },
        ]
      : game.moves;

    let ratingChanges: RatingChanges | undefined;
    if (
      isEligibleForRatedUpdate({
        mode: game.mode,
        rated: game.rated,
        status: patch.status,
        result: patch.result,
        whiteId: game.whiteId,
        blackId: game.blackId,
      }) &&
      (patch.result === '1-0' || patch.result === '0-1' || patch.result === '1/2-1/2')
    ) {
      const alreadyRated = this.ratingEvents.some((e) => e.gameId === game.gameId);
      if (!alreadyRated) {
        const wKey = `${game.whiteId}:${game.category}`;
        const bKey = `${game.blackId}:${game.category}`;
        const wRow = this.ratings.get(wKey) ?? {
          rating: INITIAL_RATING,
          gamesPlayed: 0,
          version: 0,
          highestRating: INITIAL_RATING,
        };
        const bRow = this.ratings.get(bKey) ?? {
          rating: INITIAL_RATING,
          gamesPlayed: 0,
          version: 0,
          highestRating: INITIAL_RATING,
        };

        const computed = computeMatchRatingUpdates({
          whiteRating: wRow.rating,
          blackRating: bRow.rating,
          result: patch.result,
        });

        this.ratings.set(wKey, {
          rating: computed.whiteAfter,
          gamesPlayed: wRow.gamesPlayed + 1,
          version: wRow.version + 1,
          highestRating: Math.max(wRow.highestRating, computed.whiteAfter),
        });
        this.ratings.set(bKey, {
          rating: computed.blackAfter,
          gamesPlayed: bRow.gamesPlayed + 1,
          version: bRow.version + 1,
          highestRating: Math.max(bRow.highestRating, computed.blackAfter),
        });

        const nowIso = new Date().toISOString();
        this.ratingEvents.push(
          {
            gameId: game.gameId,
            playerId: game.whiteId,
            category: game.category,
            ratingBefore: computed.whiteBefore,
            ratingAfter: computed.whiteAfter,
            delta: computed.whiteDelta,
            createdAt: nowIso,
          },
          {
            gameId: game.gameId,
            playerId: game.blackId,
            category: game.category,
            ratingBefore: computed.blackBefore,
            ratingAfter: computed.blackAfter,
            delta: computed.blackDelta,
            createdAt: nowIso,
          },
        );
        ratingChanges = {
          whiteBefore: computed.whiteBefore,
          whiteAfter: computed.whiteAfter,
          whiteDelta: computed.whiteDelta,
          blackBefore: computed.blackBefore,
          blackAfter: computed.blackAfter,
          blackDelta: computed.blackDelta,
        };
      }
    }

    const updated: StoredGameRecord = {
      ...game,
      currentFen: patch.currentFen,
      ply: patch.ply,
      version: patch.version,
      whiteMs: patch.whiteMs,
      blackMs: patch.blackMs,
      activeColor: patch.activeColor,
      clockAnchorMs: patch.clockAnchorMs,
      pendingDrawBy: patch.pendingDrawBy,
      status: patch.status,
      result: patch.result,
      termination: patch.termination,
      endedAt: patch.status !== 'active' ? new Date().toISOString() : game.endedAt,
      moves: nextMoves,
      ratingChanges: ratingChanges ?? game.ratingChanges,
    };

    this.games.set(params.gameId, updated);
    if (updated.status !== 'active') {
      this.seats.delete(updated.whiteId);
      this.seats.delete(updated.blackId);
    }

    const snapshot = toGameSnapshot(updated, Date.now());
    const ack: CommandAck = {
      ok: true,
      commandId: params.commandId,
      version: updated.version,
      snapshot,
    };

    this.commands.set(cmdKey, {
      gameId: params.gameId,
      commandId: params.commandId,
      actorId: params.actorId,
      commandType: params.commandType,
      requestHash: params.requestHash,
      outcome: 'accepted',
      response: ack,
    });

    return ack;
  }

  async abortAllActiveGamesOnStartup(): Promise<number> {
    let aborted = 0;
    for (const [gameId, game] of this.games.entries()) {
      if (game.status === 'active') {
        this.games.set(gameId, {
          ...game,
          status: 'aborted',
          result: '*',
          termination: 'interrupted',
          activeColor: null,
          clockAnchorMs: null,
          pendingDrawBy: null,
          endedAt: new Date().toISOString(),
          version: game.version + 1,
        });
        this.seats.delete(game.whiteId);
        this.seats.delete(game.blackId);
        aborted += 1;
      }
    }
    return aborted;
  }

  async createInvitation(params: {
    creatorId: string;
    presetId: TimeControlPresetId;
    colorPreference: ColorPreference;
    ttlMs?: number;
  }): Promise<{ invitationId: string; token: string; metadata: InvitationMetadata }> {
    const creator = this.profiles.get(params.creatorId);
    if (!creator) throw new Error('PLAYER_NOT_FOUND');

    const preset = TIME_CONTROL_PRESETS[params.presetId];
    const token = randomBytes(24).toString('base64url');
    const tokenHash = hashInvitationToken(token);
    const id = randomUUID();
    const now = Date.now();
    const expiresAtMs = now + (params.ttlMs ?? 15 * 60_000);

    const inv: StoredInvitation = {
      id,
      creatorId: params.creatorId,
      tokenHash,
      category: preset.category,
      baseMs: preset.baseMs,
      incrementMs: preset.incrementMs,
      colorPreference: params.colorPreference,
      status: 'open',
      createdAtMs: now,
      expiresAtMs,
      redeemedBy: null,
      redeemedAtMs: null,
      gameId: null,
    };
    this.invitations.set(id, inv);
    this.tokenHashToInviteId.set(tokenHash, id);

    return {
      invitationId: id,
      token,
      metadata: {
        invitationId: id,
        hostHandle: creator.handle,
        hostDisplayName: creator.displayName,
        category: inv.category,
        baseMs: inv.baseMs,
        incrementMs: inv.incrementMs,
        colorPreference: inv.colorPreference,
        status: inv.status,
        expiresAtMs: inv.expiresAtMs,
        gameId: null,
      },
    };
  }

  async getInvitationByToken(token: string): Promise<InvitationMetadata | null> {
    const id = this.tokenHashToInviteId.get(hashInvitationToken(token));
    if (!id) return null;
    const inv = this.invitations.get(id);
    if (!inv) return null;
    if (inv.status === 'open' && Date.now() >= inv.expiresAtMs) {
      inv.status = 'expired';
    }
    const creator = this.profiles.get(inv.creatorId);
    if (!creator) return null;
    return {
      invitationId: inv.id,
      hostHandle: creator.handle,
      hostDisplayName: creator.displayName,
      category: inv.category,
      baseMs: inv.baseMs,
      incrementMs: inv.incrementMs,
      colorPreference: inv.colorPreference,
      status: inv.status,
      expiresAtMs: inv.expiresAtMs,
      gameId: inv.gameId,
    };
  }

  async revokeInvitation(invitationId: string, actorId: string): Promise<boolean> {
    const inv = this.invitations.get(invitationId);
    if (!inv || inv.creatorId !== actorId || inv.status !== 'open') return false;
    inv.status = 'cancelled';
    return true;
  }

  async redeemInvitation(params: {
    token: string;
    redeemerId: string;
    clockAnchorMs: number;
    randomFn?: () => number;
  }): Promise<
    | { ok: true; game: StoredGameRecord; invitationId: string }
    | { ok: false; code: 'NOT_AUTHORIZED' | 'VALIDATION_ERROR'; message: string }
  > {
    const id = this.tokenHashToInviteId.get(hashInvitationToken(params.token));
    if (!id) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Invalid invitation link.' };
    }
    const inv = this.invitations.get(id);
    if (!inv) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Invitation not found.' };
    }

    if (inv.status === 'consumed' && inv.redeemedBy === params.redeemerId && inv.gameId) {
      const existing = this.games.get(inv.gameId);
      if (existing) return { ok: true, game: existing, invitationId: inv.id };
    }

    if (inv.status === 'open' && Date.now() >= inv.expiresAtMs) {
      inv.status = 'expired';
    }
    if (inv.status !== 'open') {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message:
          inv.status === 'expired'
            ? 'Invitation has expired.'
            : inv.status === 'cancelled'
              ? 'Invitation was cancelled by host.'
              : 'Invitation has already been accepted.',
      };
    }
    if (inv.creatorId === params.redeemerId) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'You cannot accept your own invitation.',
      };
    }
    if (this.seats.has(inv.creatorId) || this.seats.has(params.redeemerId)) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'One of the players already has an active online game.',
      };
    }

    const hostWhite =
      inv.colorPreference === 'white'
        ? true
        : inv.colorPreference === 'black'
          ? false
          : (params.randomFn ?? Math.random)() < 0.5;

    const game = await this.createGameWithSeats({
      whiteId: hostWhite ? inv.creatorId : params.redeemerId,
      blackId: hostWhite ? params.redeemerId : inv.creatorId,
      mode: 'private',
      category: inv.category,
      rated: false,
      baseMs: inv.baseMs,
      incrementMs: inv.incrementMs,
      clockAnchorMs: params.clockAnchorMs,
    });

    inv.status = 'consumed';
    inv.redeemedBy = params.redeemerId;
    inv.redeemedAtMs = Date.now();
    inv.gameId = game.gameId;

    return { ok: true, game, invitationId: inv.id };
  }

  private buildMatchHistoryItem(
    game: StoredGameRecord,
    perspectivePlayerId?: string,
  ): MatchHistoryItem {
    const playerColor: 'w' | 'b' | null =
      perspectivePlayerId === game.whiteId
        ? 'w'
        : perspectivePlayerId === game.blackId
          ? 'b'
          : null;
    const opponentHandle =
      playerColor === 'b' ? game.whiteProfile.handle : game.blackProfile.handle;
    const result = game.result ?? '*';
    const myOutcome: 'win' | 'loss' | 'draw' | 'aborted' =
      result === '*'
        ? 'aborted'
        : result === '1/2-1/2'
          ? 'draw'
          : (playerColor === 'w' && result === '1-0') || (playerColor === 'b' && result === '0-1')
            ? 'win'
            : 'loss';
    let ratingDelta: number | null = null;
    if (game.ratingChanges && playerColor) {
      ratingDelta =
        playerColor === 'w' ? game.ratingChanges.whiteDelta : game.ratingChanges.blackDelta;
    }
    return {
      gameId: game.gameId,
      mode: game.mode,
      rated: game.rated,
      category: game.category,
      baseMs: game.baseMs,
      incrementMs: game.incrementMs,
      whiteHandle: game.whiteProfile.handle,
      blackHandle: game.blackProfile.handle,
      opponentHandle,
      playerColor,
      myOutcome,
      result,
      termination: game.termination,
      ply: game.ply,
      moveCount: Math.ceil(game.ply / 2),
      ratingDelta,
      startedAt: game.startedAt,
      endedAt: game.endedAt,
    };
  }

  async getPublicProfileByHandle(handle: string): Promise<PublicProfileResponse | null> {
    const id = this.handleToProfileId.get(handle.toLowerCase());
    if (!id) return null;
    const profile = this.profiles.get(id);
    if (!profile || profile.status !== 'active') return null;

    const categories: RatingCategory[] = ['bullet', 'blitz', 'rapid'];
    const ratings: CategoryRatingSummary[] = categories.map((category) => {
      const row = this.ratings.get(`${id}:${category}`);
      const rating = row?.rating ?? INITIAL_RATING;
      const gamesPlayed = row?.gamesPlayed ?? 0;
      return {
        category,
        rating,
        gamesPlayed,
        provisional: gamesPlayed < 10,
        tier: getRankingTier(rating),
        highestRating: row?.highestRating ?? rating,
      };
    });

    const completed = Array.from(this.games.values()).filter(
      (g) => g.status === 'completed' && (g.whiteId === id || g.blackId === id),
    );
    let wins = 0;
    let losses = 0;
    let draws = 0;
    for (const g of completed) {
      if (g.result === '1/2-1/2') draws += 1;
      else if ((g.result === '1-0' && g.whiteId === id) || (g.result === '0-1' && g.blackId === id))
        wins += 1;
      else losses += 1;
    }
    const totalGames = completed.length;

    const historyPoints: RatingHistoryPoint[] = this.ratingEvents
      .filter((e) => e.playerId === id)
      .slice(-20)
      .map((e) => ({
        gameId: e.gameId,
        category: e.category,
        ratingAfter: e.ratingAfter,
        delta: e.delta,
        createdAt: e.createdAt,
      }));

    const recentMatches = completed
      .filter((g) => g.mode === 'public')
      .slice(-10)
      .reverse()
      .map((g) => this.buildMatchHistoryItem(g, id));

    return {
      handle: profile.handle,
      displayName: profile.displayName,
      bio: profile.bio,
      createdAt: profile.createdAt,
      ratings,
      stats: {
        totalGames,
        wins,
        losses,
        draws,
        winPercentage: totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0,
      },
      ratingHistory: historyPoints,
      recentMatches,
    };
  }

  async updateOwnProfile(
    playerId: string,
    input: ProfileUpdateInput,
  ): Promise<PlayerProfileRecord | null> {
    const existing = this.profiles.get(playerId);
    if (!existing || existing.status !== 'active') return null;
    const updated: PlayerProfileRecord = {
      ...existing,
      displayName: input.displayName,
      bio: input.bio,
    };
    this.profiles.set(playerId, updated);
    return updated;
  }

  async getLeaderboard(params: {
    category: RatingCategory;
    search?: string;
    page: number;
    limit: number;
    viewerId?: string;
  }): Promise<LeaderboardResponse> {
    const eligible: Array<{ profile: PlayerProfileRecord; row: StoredRatingRow }> = [];
    for (const [key, row] of this.ratings.entries()) {
      const [pid, cat] = key.split(':');
      if (cat !== params.category || row.gamesPlayed <= 0 || !pid) continue;
      const profile = this.profiles.get(pid);
      if (!profile || profile.status !== 'active') continue;
      eligible.push({ profile, row });
    }

    eligible.sort((a, b) => {
      if (b.row.rating !== a.row.rating) return b.row.rating - a.row.rating;
      return a.profile.id.localeCompare(b.profile.id);
    });

    const rankedAll: LeaderboardEntry[] = eligible.map((item, idx) => ({
      rank: idx + 1,
      handle: item.profile.handle,
      displayName: item.profile.displayName,
      rating: item.row.rating,
      gamesPlayed: item.row.gamesPlayed,
      tier: getRankingTier(item.row.rating),
      isCurrentUser: params.viewerId ? item.profile.id === params.viewerId : false,
    }));

    const myEntry = params.viewerId
      ? (rankedAll.find((e) => this.handleToProfileId.get(e.handle) === params.viewerId) ?? null)
      : null;

    const searchTerm = params.search?.trim().toLowerCase();
    const filtered = searchTerm
      ? rankedAll.filter((e) => e.handle.includes(searchTerm))
      : rankedAll;

    const start = (params.page - 1) * params.limit;
    return {
      category: params.category,
      page: params.page,
      limit: params.limit,
      total: filtered.length,
      entries: filtered.slice(start, start + params.limit),
      myEntry,
    };
  }

  async getMatchHistory(params: HistoryQueryParams): Promise<MatchHistoryResponse> {
    const all = Array.from(this.games.values())
      .filter(
        (g) =>
          g.status === 'completed' &&
          (g.whiteId === params.playerId || g.blackId === params.playerId),
      )
      .filter((g) => (params.mode ? g.mode === params.mode : true))
      .filter((g) => (params.rated !== undefined ? g.rated === params.rated : true))
      .filter((g) => (params.category ? g.category === params.category : true))
      .filter((g) => {
        if (!params.resultFilter) return true;
        const isWhite = g.whiteId === params.playerId;
        const won = (isWhite && g.result === '1-0') || (!isWhite && g.result === '0-1');
        const drew = g.result === '1/2-1/2';
        if (params.resultFilter === 'win') return won;
        if (params.resultFilter === 'draw') return drew;
        return !won && !drew;
      })
      .reverse();

    const start = (params.page - 1) * params.limit;
    return {
      page: params.page,
      limit: params.limit,
      total: all.length,
      items: all
        .slice(start, start + params.limit)
        .map((g) => this.buildMatchHistoryItem(g, params.playerId)),
    };
  }

  async getGameReplay(gameId: string, viewerId?: string): Promise<GameSnapshot | null> {
    const game = this.games.get(gameId);
    if (!game || game.status === 'active') return null;
    if (game.mode === 'private' && viewerId !== game.whiteId && viewerId !== game.blackId) {
      return null;
    }
    return toGameSnapshot(game, Date.now());
  }

  async close(): Promise<void> {}
}

/**
 * Optimized PostgreSQL transactional repository backed by `chess_private`.
 * Uses schema-qualified SQL, pre-warmed pool, single-query loads, and CTE writes
 * to minimize round-trips without sacrificing transaction safety or locks.
 */
export interface CommandLatencySample {
  readonly poolWaitMs: number;
  readonly beginMs: number;
  readonly readMs: number;
  readonly writeMs: number;
  readonly commitMs: number;
  readonly totalMs: number;
}

export class PostgresGameRepository implements GameRepository {
  readonly mode = 'postgres' as const;
  private readonly pool: Pool;
  private readonly gameCache = new Map<string, StoredGameRecord>();
  private readonly commandCache = new Map<string, StoredCommandRecord>();
  readonly commandLatencySamples: CommandLatencySample[] = [];

  constructor(databaseUrl: string) {
    const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 12,
      min: 4,
      idleTimeoutMillis: 30_000,
    });
  }

  private cacheActiveGame(game: StoredGameRecord): void {
    if (game.status !== 'active') {
      this.gameCache.delete(game.gameId);
      return;
    }
    if (this.gameCache.size >= 500 && !this.gameCache.has(game.gameId)) {
      const oldest = this.gameCache.keys().next().value;
      if (oldest) this.gameCache.delete(oldest);
    }
    this.gameCache.set(game.gameId, game);
  }

  private cacheCommand(rec: StoredCommandRecord): void {
    const key = `${rec.gameId}:${rec.commandId}`;
    if (this.commandCache.size >= 2000 && !this.commandCache.has(key)) {
      const oldest = this.commandCache.keys().next().value;
      if (oldest) this.commandCache.delete(oldest);
    }
    this.commandCache.set(key, rec);
  }

  async warmUp(): Promise<void> {
    await Promise.all(Array.from({ length: 4 }, () => this.pool.query('select 1')));
  }

  getPool(): Pool {
    return this.pool;
  }

  private async resolveStaffRole(client: PoolClient, playerId: string): Promise<StaffRole> {
    const res = await client.query<{ role: 'moderator' | 'admin' }>(
      `select role from chess_private.staff_roles where player_id = $1`,
      [playerId],
    );
    if (res.rows.some((r) => r.role === 'admin')) return 'admin';
    if (res.rows.some((r) => r.role === 'moderator')) return 'moderator';
    return 'player';
  }

  private async withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getOrCreateProfileByAuth(params: {
    authUserId: string;
    handleHint: string;
    displayName: string;
  }): Promise<PlayerProfileRecord> {
    return this.withTx(async (client) => {
      const found = await client.query<{
        id: string;
        auth_user_id: string;
        handle: string;
        display_name: string;
        bio: string;
        created_at: Date;
        status: 'active' | 'disabled' | 'deleted';
      }>(
        'select id, auth_user_id, handle, display_name, bio, created_at, status from chess_private.profiles where auth_user_id = $1',
        [params.authUserId],
      );
      if (found.rows[0]) {
        const r = found.rows[0];
        const staffRole = await this.resolveStaffRole(client, r.id);
        return {
          id: r.id,
          authUserId: r.auth_user_id,
          handle: r.handle,
          displayName: r.display_name,
          bio: r.bio,
          createdAt: r.created_at.toISOString(),
          status: r.status,
          staffRole,
        };
      }

      const baseHandle = sanitizeHandle(params.handleHint, params.authUserId.slice(0, 6));
      const existingHandle = await client.query<{ id: string }>(
        'select id from chess_private.profiles where handle = $1',
        [baseHandle],
      );
      const finalHandle = existingHandle.rows[0]
        ? sanitizeHandle(
            `${baseHandle.slice(0, 16)}_${params.authUserId.slice(0, 6)}`,
            params.authUserId.slice(0, 6),
          )
        : baseHandle;

      const inserted = await client.query<{
        id: string;
        auth_user_id: string;
        handle: string;
        display_name: string;
        bio: string;
        created_at: Date;
        status: 'active' | 'disabled' | 'deleted';
      }>(
        `insert into chess_private.profiles (auth_user_id, handle, display_name)
         values ($1, $2, $3)
         returning id, auth_user_id, handle, display_name, bio, created_at, status`,
        [params.authUserId, finalHandle, params.displayName.slice(0, 50) || finalHandle],
      );
      const row = inserted.rows[0]!;
      await client.query(
        'insert into chess_private.preferences (player_id) values ($1) on conflict do nothing',
        [row.id],
      );
      return {
        id: row.id,
        authUserId: row.auth_user_id,
        handle: row.handle,
        displayName: row.display_name,
        bio: row.bio,
        createdAt: row.created_at.toISOString(),
        status: row.status,
      };
    });
  }

  async getProfileById(playerId: string): Promise<PlayerProfileRecord | null> {
    const res = await this.pool.query<{
      id: string;
      auth_user_id: string;
      handle: string;
      display_name: string;
      bio: string;
      created_at: Date;
      status: 'active' | 'disabled' | 'deleted';
    }>(
      'select id, auth_user_id, handle, display_name, bio, created_at, status from chess_private.profiles where id = $1',
      [playerId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      authUserId: r.auth_user_id,
      handle: r.handle,
      displayName: r.display_name,
      bio: r.bio,
      createdAt: r.created_at.toISOString(),
      status: r.status,
    };
  }

  async isPlayerSuspended(playerId: string): Promise<boolean> {
    const res = await this.pool.query<{ exists: boolean }>(
      `select exists(
        select 1 from chess_private.sanctions
        where player_id = $1
          and kind in ('online_suspension', 'account_ban')
          and revoked_at is null
          and (ends_at is null or ends_at > now())
      ) as exists`,
      [playerId],
    );
    return Boolean(res.rows[0]?.exists);
  }

  async getActiveSeatForPlayer(
    playerId: string,
  ): Promise<{ gameId: string; color: 'w' | 'b' } | null> {
    const res = await this.pool.query<{ game_id: string; color: 'w' | 'b' }>(
      'select game_id, color from chess_private.active_game_seats where player_id = $1',
      [playerId],
    );
    if (!res.rows[0]) return null;
    return { gameId: res.rows[0].game_id, color: res.rows[0].color };
  }

  async countActiveGames(): Promise<number> {
    const res = await this.pool.query<{ count: string }>(
      "select count(*)::text as count from chess_private.games where status = 'active'",
    );
    return Number.parseInt(res.rows[0]?.count ?? '0', 10);
  }

  async getPlayerRating(playerId: string, category: RatingCategory): Promise<number> {
    const res = await this.pool.query<{ rating: number }>(
      'select rating from chess_private.ratings where player_id = $1 and category = $2::chess_private.rating_category',
      [playerId, category],
    );
    return res.rows[0]?.rating ?? INITIAL_RATING;
  }

  private async insertGameAndSeatsInTx(
    client: PoolClient,
    params: CreateGameParams,
  ): Promise<StoredGameRecord> {
    const [firstId, secondId] =
      params.whiteId < params.blackId
        ? [params.whiteId, params.blackId]
        : [params.blackId, params.whiteId];

    await client.query(
      'select id from chess_private.profiles where id in ($1, $2) order by id for update',
      [firstId, secondId],
    );

    const anchorIso = new Date(params.clockAnchorMs).toISOString();
    const inserted = await client.query<{ id: string }>(
      `with new_game as (
         insert into chess_private.games (
           white_id, black_id, mode, category, rated, status,
           initial_fen, current_fen, ply, version,
           base_ms, increment_ms, white_ms, black_ms, active_color, clock_anchor_at
         ) values ($1, $2, $3, $4, $5, 'active', $6, $6, 0, 0, $7::integer, $8::integer, $7::bigint, $7::bigint, 'w', $9)
         returning id
       ), seats as (
         insert into chess_private.active_game_seats (player_id, game_id, color)
         select $1, id, 'w' from new_game
         union all
         select $2, id, 'b' from new_game
       )
       select id from new_game`,
      [
        params.whiteId,
        params.blackId,
        params.mode,
        params.category,
        params.rated,
        STANDARD_START_FEN,
        params.baseMs,
        params.incrementMs,
        anchorIso,
      ],
    );

    const loaded = await this.loadGameInTx(client, inserted.rows[0]!.id);
    if (!loaded) throw new Error('GAME_CREATE_FAILED');
    this.cacheActiveGame(loaded);
    return loaded;
  }

  async createGameWithSeats(params: CreateGameParams): Promise<StoredGameRecord> {
    return this.withTx((client) => this.insertGameAndSeatsInTx(client, params));
  }

  /**
   * Single-RTT transactional game load (game row locked FOR UPDATE + white/black profiles + ordered moves).
   */
  private async loadGameInTx(client: PoolClient, gameId: string): Promise<StoredGameRecord | null> {
    const res = await client.query<{
      id: string;
      white_id: string;
      black_id: string;
      mode: 'public' | 'private';
      category: RatingCategory;
      rated: boolean;
      status: 'active' | 'completed' | 'aborted';
      initial_fen: string;
      current_fen: string;
      ply: number;
      version: string;
      base_ms: number;
      increment_ms: number;
      white_ms: string;
      black_ms: string;
      active_color: 'w' | 'b' | null;
      clock_anchor_at: Date | null;
      pending_draw_by: string | null;
      result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
      termination: string | null;
      started_at: Date;
      ended_at: Date | null;
      w_handle: string;
      w_display: string;
      w_status: 'active' | 'disabled' | 'deleted';
      b_handle: string;
      b_display: string;
      b_status: 'active' | 'disabled' | 'deleted';
      moves_json: SnapshotMove[];
    }>(
      `select g.*,
              pw.handle as w_handle, pw.display_name as w_display, pw.status as w_status,
              pb.handle as b_handle, pb.display_name as b_display, pb.status as b_status,
              coalesce((
                select json_agg(
                  json_build_object(
                    'ply', m.ply,
                    'uci', m.uci,
                    'san', m.san,
                    'fenAfter', m.fen_after,
                    'whiteMs', m.white_ms,
                    'blackMs', m.black_ms
                  ) order by m.ply asc
                )
                from chess_private.game_moves m
                where m.game_id = g.id
              ), '[]'::json) as moves_json
       from chess_private.games g
       join chess_private.profiles pw on pw.id = g.white_id
       join chess_private.profiles pb on pb.id = g.black_id
       where g.id = $1
       for update of g`,
      [gameId],
    );

    const g = res.rows[0];
    if (!g) return null;

    return {
      gameId: g.id,
      whiteId: g.white_id,
      blackId: g.black_id,
      mode: g.mode,
      category: g.category,
      rated: g.rated,
      status: g.status,
      initialFen: g.initial_fen,
      currentFen: g.current_fen,
      ply: g.ply,
      version: Number(g.version),
      baseMs: g.base_ms,
      incrementMs: g.increment_ms,
      whiteMs: Number(g.white_ms),
      blackMs: Number(g.black_ms),
      activeColor: g.active_color,
      clockAnchorMs: g.clock_anchor_at ? g.clock_anchor_at.getTime() : null,
      pendingDrawBy: g.pending_draw_by,
      result: g.result,
      termination: g.termination,
      startedAt: g.started_at.toISOString(),
      endedAt: g.ended_at ? g.ended_at.toISOString() : null,
      moves: g.moves_json.map((m) => ({
        ply: Number(m.ply),
        uci: m.uci,
        san: m.san,
        fenAfter: m.fenAfter,
        whiteMs: Number(m.whiteMs),
        blackMs: Number(m.blackMs),
      })),
      whiteProfile: {
        id: g.white_id,
        authUserId: '',
        handle: g.w_handle,
        displayName: g.w_display,
        bio: '',
        createdAt: '',
        status: g.w_status,
      },
      blackProfile: {
        id: g.black_id,
        authUserId: '',
        handle: g.b_handle,
        displayName: g.b_display,
        bio: '',
        createdAt: '',
        status: g.b_status,
      },
    };
  }

  async getGame(gameId: string): Promise<StoredGameRecord | null> {
    return this.withTx((client) => this.loadGameInTx(client, gameId));
  }

  async runGameCommand(params: {
    gameId: string;
    commandId: string;
    actorId: string | null;
    commandType: string;
    requestHash: string;
    expectedVersion: number | null;
    apply: (game: StoredGameRecord) =>
      | { ok: true; patch: GameMutationPatch }
      | {
          ok: false;
          code:
            | 'ILLEGAL_MOVE'
            | 'NOT_YOUR_TURN'
            | 'STALE_VERSION'
            | 'GAME_ENDED'
            | 'NOT_STARTED'
            | 'INVALID_CLAIM'
            | 'NOT_AUTHORIZED'
            | 'VALIDATION_ERROR';
          message: string;
        };
  }): Promise<CommandAck> {
    const tTotal0 = performance.now();
    const cachedCmd = this.commandCache.get(`${params.gameId}:${params.commandId}`);
    if (cachedCmd) {
      if (
        cachedCmd.actorId !== params.actorId ||
        cachedCmd.commandType !== params.commandType ||
        cachedCmd.requestHash !== params.requestHash
      ) {
        return {
          ok: false,
          commandId: params.commandId,
          code: 'VALIDATION_ERROR',
          message: 'Command ID reused with mismatched payload or actor.',
        };
      }
      return cachedCmd.response;
    }

    const cachedGame = this.gameCache.get(params.gameId);
    if (cachedGame) {
      const outcome = params.apply(cachedGame);
      if (outcome.ok) {
        const { patch } = outcome;
        let ratingChanges: RatingChanges | undefined;
        const eligibleForRating =
          isEligibleForRatedUpdate({
            mode: cachedGame.mode,
            rated: cachedGame.rated,
            status: patch.status,
            result: patch.result,
            whiteId: cachedGame.whiteId,
            blackId: cachedGame.blackId,
          }) &&
          (patch.result === '1-0' || patch.result === '0-1' || patch.result === '1/2-1/2');

        if (
          eligibleForRating &&
          (patch.result === '1-0' || patch.result === '0-1' || patch.result === '1/2-1/2')
        ) {
          const rRes = await this.pool.query<{ player_id: string; rating: number }>(
            `select player_id, rating from chess_private.ratings
             where category = $1::chess_private.rating_category and player_id in ($2, $3)`,
            [cachedGame.category, cachedGame.whiteId, cachedGame.blackId],
          );
          const wRating =
            rRes.rows.find((r) => r.player_id === cachedGame.whiteId)?.rating ?? INITIAL_RATING;
          const bRating =
            rRes.rows.find((r) => r.player_id === cachedGame.blackId)?.rating ?? INITIAL_RATING;
          const calc = computeMatchRatingUpdates({
            whiteRating: wRating,
            blackRating: bRating,
            result: patch.result,
          });
          ratingChanges = {
            whiteBefore: calc.whiteBefore,
            whiteAfter: calc.whiteAfter,
            whiteDelta: calc.whiteDelta,
            blackBefore: calc.blackBefore,
            blackAfter: calc.blackAfter,
            blackDelta: calc.blackDelta,
          };
        }

        const nextMoves = patch.appendedMove
          ? [
              ...cachedGame.moves,
              {
                ply: patch.appendedMove.ply,
                uci: patch.appendedMove.uci,
                san: patch.appendedMove.san,
                fenAfter: patch.appendedMove.fenAfter,
                whiteMs: patch.appendedMove.whiteMs,
                blackMs: patch.appendedMove.blackMs,
              },
            ]
          : cachedGame.moves;

        const updated: StoredGameRecord = {
          ...cachedGame,
          currentFen: patch.currentFen,
          ply: patch.ply,
          version: patch.version,
          whiteMs: patch.whiteMs,
          blackMs: patch.blackMs,
          activeColor: patch.activeColor,
          clockAnchorMs: patch.clockAnchorMs,
          pendingDrawBy: patch.pendingDrawBy,
          status: patch.status,
          result: patch.result,
          termination: patch.termination,
          endedAt: patch.status !== 'active' ? new Date().toISOString() : cachedGame.endedAt,
          moves: nextMoves,
          ratingChanges: ratingChanges ?? cachedGame.ratingChanges,
        };

        const snapshot = toGameSnapshot(updated, Date.now());
        const ack: CommandAck = {
          ok: true,
          commandId: params.commandId,
          version: snapshot.version,
          snapshot,
        };

        const tWrite0 = performance.now();
        const commitRes = await this.pool.query<{ res: CommandAck }>(
          `select chess_private.commit_game_command(
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
             $15::chess_private.game_status, $16::chess_private.result_code, $17, $18::jsonb,
             $19, $20, $21, $22, $23, $24, $25, $26, $27, $28
           ) as res`,
          [
            params.gameId,
            params.commandId,
            params.actorId,
            params.commandType,
            params.requestHash,
            params.expectedVersion,
            patch.currentFen,
            patch.ply,
            patch.version,
            patch.whiteMs,
            patch.blackMs,
            patch.activeColor,
            patch.clockAnchorMs ? new Date(patch.clockAnchorMs).toISOString() : null,
            patch.pendingDrawBy,
            patch.status,
            patch.result,
            patch.termination,
            JSON.stringify(ack),
            patch.appendedMove?.playerId ?? null,
            patch.appendedMove?.uci ?? null,
            patch.appendedMove?.san ?? null,
            Boolean(eligibleForRating && ratingChanges),
            ratingChanges?.whiteBefore ?? null,
            ratingChanges?.whiteAfter ?? null,
            ratingChanges?.blackBefore ?? null,
            ratingChanges?.blackAfter ?? null,
            32,
            'elo_k32_v1',
          ],
        );
        const writeMs = performance.now() - tWrite0;
        const totalMs = performance.now() - tTotal0;
        const finalAck = commitRes.rows[0]?.res ?? ack;
        if (finalAck.ok) {
          this.cacheActiveGame(updated);
          this.cacheCommand({
            gameId: params.gameId,
            commandId: params.commandId,
            actorId: params.actorId,
            commandType: params.commandType,
            requestHash: params.requestHash,
            outcome: 'accepted',
            response: finalAck,
          });
        } else {
          this.gameCache.delete(params.gameId);
        }
        if (this.commandLatencySamples.length < 500) {
          this.commandLatencySamples.push({
            poolWaitMs: 0,
            beginMs: 0,
            readMs: 0,
            writeMs,
            commitMs: 0,
            totalMs,
          });
        }
        return finalAck;
      }
      // Fall through to DB read only for rejected/stale commands so DB remains authoritative for duplicate-command checks
    }

    const client = await this.pool.connect();
    const poolWaitMs = performance.now() - tTotal0;
    try {
      const beginMs = 0;
      const tRead0 = performance.now();
      const readRes = await client.query<{
        cmd_actor_id: string | null;
        cmd_type: string | null;
        cmd_request_hash: string | null;
        cmd_response: CommandAck | null;
        id: string;
        white_id: string;
        black_id: string;
        mode: 'public' | 'private';
        category: RatingCategory;
        rated: boolean;
        status: 'active' | 'completed' | 'aborted';
        initial_fen: string;
        current_fen: string;
        ply: number;
        version: string;
        base_ms: number;
        increment_ms: number;
        white_ms: string;
        black_ms: string;
        active_color: 'w' | 'b' | null;
        clock_anchor_at: Date | null;
        pending_draw_by: string | null;
        result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
        termination: string | null;
        started_at: Date;
        ended_at: Date | null;
        w_handle: string;
        w_display: string;
        w_status: 'active' | 'disabled' | 'deleted';
        b_handle: string;
        b_display: string;
        b_status: 'active' | 'disabled' | 'deleted';
        moves_json: SnapshotMove[];
      }>(
        `with existing_cmd as (
           select actor_id, command_type, request_hash, response
           from chess_private.game_commands
           where game_id = $1 and command_id = $2
         )
         select
           (select actor_id from existing_cmd) as cmd_actor_id,
           (select command_type from existing_cmd) as cmd_type,
           (select request_hash from existing_cmd) as cmd_request_hash,
           (select response from existing_cmd) as cmd_response,
           g.*,
           pw.handle as w_handle, pw.display_name as w_display, pw.status as w_status,
           pb.handle as b_handle, pb.display_name as b_display, pb.status as b_status,
           coalesce((
             select json_agg(
               json_build_object(
                 'ply', m.ply,
                 'uci', m.uci,
                 'san', m.san,
                 'fenAfter', m.fen_after,
                 'whiteMs', m.white_ms,
                 'blackMs', m.black_ms
               ) order by m.ply asc
             )
             from chess_private.game_moves m
             where m.game_id = g.id
           ), '[]'::json) as moves_json
         from chess_private.games g
         join chess_private.profiles pw on pw.id = g.white_id
         join chess_private.profiles pb on pb.id = g.black_id
         where g.id = $1`,
        [params.gameId, params.commandId],
      );
      const readMs = performance.now() - tRead0;

      const row = readRes.rows[0];
      if (!row) {
        return {
          ok: false,
          commandId: params.commandId,
          code: 'NOT_AUTHORIZED',
          message: 'Game not found or access denied.',
        };
      }

      if (row.cmd_response) {
        if (
          row.cmd_actor_id !== params.actorId ||
          row.cmd_type !== params.commandType ||
          row.cmd_request_hash !== params.requestHash
        ) {
          return {
            ok: false,
            commandId: params.commandId,
            code: 'VALIDATION_ERROR',
            message: 'Command ID reused with mismatched payload or actor.',
          };
        }
        return row.cmd_response;
      }

      const game: StoredGameRecord = {
        gameId: row.id,
        whiteId: row.white_id,
        blackId: row.black_id,
        mode: row.mode,
        category: row.category,
        rated: row.rated,
        status: row.status,
        initialFen: row.initial_fen,
        currentFen: row.current_fen,
        ply: row.ply,
        version: Number(row.version),
        baseMs: row.base_ms,
        incrementMs: row.increment_ms,
        whiteMs: Number(row.white_ms),
        blackMs: Number(row.black_ms),
        activeColor: row.active_color,
        clockAnchorMs: row.clock_anchor_at ? row.clock_anchor_at.getTime() : null,
        pendingDrawBy: row.pending_draw_by,
        result: row.result,
        termination: row.termination,
        startedAt: row.started_at.toISOString(),
        endedAt: row.ended_at ? row.ended_at.toISOString() : null,
        moves: Array.isArray(row.moves_json) ? row.moves_json : [],
        whiteProfile: {
          id: row.white_id,
          authUserId: '',
          handle: row.w_handle,
          displayName: row.w_display,
          bio: '',
          createdAt: row.started_at.toISOString(),
          status: row.w_status,
        },
        blackProfile: {
          id: row.black_id,
          authUserId: '',
          handle: row.b_handle,
          displayName: row.b_display,
          bio: '',
          createdAt: row.started_at.toISOString(),
          status: row.b_status,
        },
      };

      const tWrite0 = performance.now();
      const outcome = params.apply(game);
      if (!outcome.ok) {
        const ack: CommandAck = {
          ok: false,
          commandId: params.commandId,
          code: outcome.code,
          message: outcome.message,
          snapshot: toGameSnapshot(game, Date.now()),
        };
        if (params.actorId !== null) {
          await client.query(
            `insert into chess_private.game_commands (game_id, command_id, actor_id, command_type, request_hash, expected_version, outcome, response)
             values ($1, $2, $3, $4, $5, $6, 'rejected', $7::jsonb)
             on conflict (game_id, command_id) do nothing`,
            [
              params.gameId,
              params.commandId,
              params.actorId,
              params.commandType,
              params.requestHash,
              params.expectedVersion,
              JSON.stringify(ack),
            ],
          );
        }
        return ack;
      }

      const { patch } = outcome;
      let ratingChanges: RatingChanges | undefined;
      const eligibleForRating =
        isEligibleForRatedUpdate({
          mode: game.mode,
          rated: game.rated,
          status: patch.status,
          result: patch.result,
          whiteId: game.whiteId,
          blackId: game.blackId,
        }) &&
        (patch.result === '1-0' || patch.result === '0-1' || patch.result === '1/2-1/2');

      if (
        eligibleForRating &&
        (patch.result === '1-0' || patch.result === '0-1' || patch.result === '1/2-1/2')
      ) {
        const rRes = await client.query<{ player_id: string; rating: number }>(
          `select player_id, rating from chess_private.ratings
           where category = $1::chess_private.rating_category and player_id in ($2, $3)`,
          [game.category, game.whiteId, game.blackId],
        );
        const wRating =
          rRes.rows.find((r) => r.player_id === game.whiteId)?.rating ?? INITIAL_RATING;
        const bRating =
          rRes.rows.find((r) => r.player_id === game.blackId)?.rating ?? INITIAL_RATING;
        const calc = computeMatchRatingUpdates({
          whiteRating: wRating,
          blackRating: bRating,
          result: patch.result,
        });
        ratingChanges = {
          whiteBefore: calc.whiteBefore,
          whiteAfter: calc.whiteAfter,
          whiteDelta: calc.whiteDelta,
          blackBefore: calc.blackBefore,
          blackAfter: calc.blackAfter,
          blackDelta: calc.blackDelta,
        };
      }

      const nextMoves = patch.appendedMove
        ? [
            ...game.moves,
            {
              ply: patch.appendedMove.ply,
              uci: patch.appendedMove.uci,
              san: patch.appendedMove.san,
              fenAfter: patch.appendedMove.fenAfter,
              whiteMs: patch.appendedMove.whiteMs,
              blackMs: patch.appendedMove.blackMs,
            },
          ]
        : game.moves;

      const updated: StoredGameRecord = {
        ...game,
        currentFen: patch.currentFen,
        ply: patch.ply,
        version: patch.version,
        whiteMs: patch.whiteMs,
        blackMs: patch.blackMs,
        activeColor: patch.activeColor,
        clockAnchorMs: patch.clockAnchorMs,
        pendingDrawBy: patch.pendingDrawBy,
        status: patch.status,
        result: patch.result,
        termination: patch.termination,
        endedAt: patch.status !== 'active' ? new Date().toISOString() : game.endedAt,
        moves: nextMoves,
        ratingChanges: ratingChanges ?? game.ratingChanges,
      };

      const snapshot = toGameSnapshot(updated, Date.now());
      const ack: CommandAck = {
        ok: true,
        commandId: params.commandId,
        version: snapshot.version,
        snapshot,
      };

      // Single-RTT atomic commit via PL/pgSQL function (implicit transaction, FOR UPDATE, moves, seats, ratings)
      const commitRes = await client.query<{ res: CommandAck }>(
        `select chess_private.commit_game_command(
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
           $15::chess_private.game_status, $16::chess_private.result_code, $17, $18::jsonb,
           $19, $20, $21, $22, $23, $24, $25, $26, $27, $28
         ) as res`,
        [
          params.gameId,
          params.commandId,
          params.actorId,
          params.commandType,
          params.requestHash,
          params.expectedVersion,
          patch.currentFen,
          patch.ply,
          patch.version,
          patch.whiteMs,
          patch.blackMs,
          patch.activeColor,
          patch.clockAnchorMs ? new Date(patch.clockAnchorMs).toISOString() : null,
          patch.pendingDrawBy,
          patch.status,
          patch.result,
          patch.termination,
          JSON.stringify(ack),
          patch.appendedMove?.playerId ?? null,
          patch.appendedMove?.uci ?? null,
          patch.appendedMove?.san ?? null,
          Boolean(eligibleForRating && ratingChanges),
          ratingChanges?.whiteBefore ?? null,
          ratingChanges?.whiteAfter ?? null,
          ratingChanges?.blackBefore ?? null,
          ratingChanges?.blackAfter ?? null,
          32,
          'elo_k32_v1',
        ],
      );

      const writeMs = performance.now() - tWrite0;
      const commitMs = 0;
      const totalMs = performance.now() - tTotal0;
      if (this.commandLatencySamples.length < 500) {
        this.commandLatencySamples.push({
          poolWaitMs,
          beginMs,
          readMs,
          writeMs,
          commitMs,
          totalMs,
        });
      }

      const finalAck = commitRes.rows[0]?.res ?? ack;
      if (finalAck.ok) {
        this.cacheActiveGame(updated);
      }
      return finalAck;
    } finally {
      client.release();
    }
  }

  private async applyAtomicRatingsInTx(
    client: PoolClient,
    game: StoredGameRecord,
    result: '1-0' | '0-1' | '1/2-1/2',
  ): Promise<RatingChanges | undefined> {
    const existing = await client.query<{ count: string }>(
      'select count(*)::text as count from chess_private.rating_events where game_id = $1',
      [game.gameId],
    );
    if (Number.parseInt(existing.rows[0]?.count ?? '0', 10) > 0) {
      return undefined;
    }

    const [firstId, secondId] =
      game.whiteId < game.blackId ? [game.whiteId, game.blackId] : [game.blackId, game.whiteId];

    await client.query(
      `insert into chess_private.ratings (player_id, category)
       values ($1, $3::chess_private.rating_category), ($2, $3::chess_private.rating_category)
       on conflict do nothing`,
      [firstId, secondId, game.category],
    );

    const locked = await client.query<{ player_id: string; rating: number }>(
      `select player_id, rating from chess_private.ratings
       where category = $3::chess_private.rating_category and player_id in ($1, $2)
       order by player_id asc
       for update`,
      [firstId, secondId, game.category],
    );

    const whiteBefore =
      locked.rows.find((r) => r.player_id === game.whiteId)?.rating ?? INITIAL_RATING;
    const blackBefore =
      locked.rows.find((r) => r.player_id === game.blackId)?.rating ?? INITIAL_RATING;

    const computed = computeMatchRatingUpdates({
      whiteRating: whiteBefore,
      blackRating: blackBefore,
      result,
    });

    await client.query(
      `update chess_private.ratings
       set rating = case when player_id = $1 then $3::integer else $4::integer end,
           games_played = games_played + 1,
           version = version + 1,
           updated_at = now()
       where category = $5::chess_private.rating_category and player_id in ($1, $2)`,
      [game.whiteId, game.blackId, computed.whiteAfter, computed.blackAfter, game.category],
    );

    await client.query(
      `insert into chess_private.rating_events (
         game_id, player_id, category, rating_before, rating_after,
         opponent_rating_before, score, k_factor, algorithm_version
       ) values
         ($1, $2, $4::chess_private.rating_category, $5, $6, $7, $8, $9, $10),
         ($1, $3, $4::chess_private.rating_category, $7, $11, $5, $12, $9, $10)`,
      [
        game.gameId,
        game.whiteId,
        game.blackId,
        game.category,
        computed.whiteBefore,
        computed.whiteAfter,
        computed.blackBefore,
        computed.whiteScore,
        computed.kFactor,
        computed.algorithmVersion,
        computed.blackAfter,
        computed.blackScore,
      ],
    );

    return {
      whiteBefore: computed.whiteBefore,
      whiteAfter: computed.whiteAfter,
      whiteDelta: computed.whiteDelta,
      blackBefore: computed.blackBefore,
      blackAfter: computed.blackAfter,
      blackDelta: computed.blackDelta,
    };
  }

  async abortAllActiveGamesOnStartup(): Promise<number> {
    this.gameCache.clear();
    this.commandCache.clear();
    return this.withTx(async (client) => {
      const res = await client.query<{ id: string }>(
        `update chess_private.games
         set status = 'aborted',
             result = '*',
             termination = 'interrupted',
             active_color = null,
             clock_anchor_at = null,
             pending_draw_by = null,
             ended_at = now(),
             version = version + 1
         where status = 'active'
         returning id`,
      );
      await client.query('delete from chess_private.active_game_seats');
      return res.rowCount ?? 0;
    });
  }

  async createInvitation(params: {
    creatorId: string;
    presetId: TimeControlPresetId;
    colorPreference: ColorPreference;
    ttlMs?: number;
  }): Promise<{ invitationId: string; token: string; metadata: InvitationMetadata }> {
    const preset = TIME_CONTROL_PRESETS[params.presetId];
    const token = randomBytes(24).toString('base64url');
    const tokenHash = hashInvitationToken(token);
    const expiresAt = new Date(Date.now() + (params.ttlMs ?? 15 * 60_000));

    const res = await this.pool.query<{
      id: string;
      handle: string;
      display_name: string;
    }>(
      `with ins as (
         insert into chess_private.invitations (
           creator_id, token_hash, category, base_ms, increment_ms, color_preference, expires_at
         ) values ($1, $2, $3::chess_private.rating_category, $4, $5, $6, $7)
         returning id, creator_id
       )
       select ins.id, p.handle, p.display_name
       from ins
       join chess_private.profiles p on p.id = ins.creator_id`,
      [
        params.creatorId,
        tokenHash,
        preset.category,
        preset.baseMs,
        preset.incrementMs,
        params.colorPreference,
        expiresAt.toISOString(),
      ],
    );
    const row = res.rows[0]!;
    return {
      invitationId: row.id,
      token,
      metadata: {
        invitationId: row.id,
        hostHandle: row.handle,
        hostDisplayName: row.display_name,
        category: preset.category,
        baseMs: preset.baseMs,
        incrementMs: preset.incrementMs,
        colorPreference: params.colorPreference,
        status: 'open',
        expiresAtMs: expiresAt.getTime(),
        gameId: null,
      },
    };
  }

  async getInvitationByToken(token: string): Promise<InvitationMetadata | null> {
    const tokenHash = hashInvitationToken(token);
    const res = await this.pool.query<{
      id: string;
      handle: string;
      display_name: string;
      category: RatingCategory;
      base_ms: number;
      increment_ms: number;
      color_preference: ColorPreference;
      status: 'open' | 'consumed' | 'cancelled' | 'expired';
      expires_at: Date;
      game_id: string | null;
    }>(
      `select i.id, p.handle, p.display_name, i.category, i.base_ms, i.increment_ms,
              i.color_preference, i.status, i.expires_at, i.game_id
       from chess_private.invitations i
       join chess_private.profiles p on p.id = i.creator_id
       where i.token_hash = $1`,
      [tokenHash],
    );
    const r = res.rows[0];
    if (!r) return null;
    const effectiveStatus =
      r.status === 'open' && r.expires_at.getTime() <= Date.now() ? 'expired' : r.status;
    return {
      invitationId: r.id,
      hostHandle: r.handle,
      hostDisplayName: r.display_name,
      category: r.category,
      baseMs: r.base_ms,
      incrementMs: r.increment_ms,
      colorPreference: r.color_preference,
      status: effectiveStatus,
      expiresAtMs: r.expires_at.getTime(),
      gameId: r.game_id,
    };
  }

  async revokeInvitation(invitationId: string, actorId: string): Promise<boolean> {
    const res = await this.pool.query(
      `update chess_private.invitations
       set status = 'cancelled'
       where id = $1 and creator_id = $2 and status = 'open'`,
      [invitationId, actorId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async redeemInvitation(params: {
    token: string;
    redeemerId: string;
    clockAnchorMs: number;
    randomFn?: () => number;
  }): Promise<
    | { ok: true; game: StoredGameRecord; invitationId: string }
    | { ok: false; code: 'NOT_AUTHORIZED' | 'VALIDATION_ERROR'; message: string }
  > {
    const tokenHash = hashInvitationToken(params.token);
    return this.withTx(async (client) => {
      const invRes = await client.query<{
        id: string;
        creator_id: string;
        category: RatingCategory;
        base_ms: number;
        increment_ms: number;
        color_preference: ColorPreference;
        status: 'open' | 'consumed' | 'cancelled' | 'expired';
        expires_at: Date;
        redeemed_by: string | null;
        game_id: string | null;
      }>('select * from chess_private.invitations where token_hash = $1 for update', [tokenHash]);
      const inv = invRes.rows[0];
      if (!inv) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Invalid invitation link.' };
      }

      if (inv.status === 'consumed' && inv.redeemed_by === params.redeemerId && inv.game_id) {
        const existing = await this.loadGameInTx(client, inv.game_id);
        if (existing) return { ok: true, game: existing, invitationId: inv.id };
      }

      if (inv.status === 'open' && inv.expires_at.getTime() <= Date.now()) {
        await client.query(
          "update chess_private.invitations set status = 'expired' where id = $1",
          [inv.id],
        );
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Invitation has expired.' };
      }

      if (inv.status !== 'open') {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message:
            inv.status === 'expired'
              ? 'Invitation has expired.'
              : inv.status === 'cancelled'
                ? 'Invitation was cancelled by host.'
                : 'Invitation has already been accepted.',
        };
      }

      if (inv.creator_id === params.redeemerId) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'You cannot accept your own invitation.',
        };
      }

      const seats = await client.query<{ player_id: string }>(
        'select player_id from chess_private.active_game_seats where player_id in ($1, $2)',
        [inv.creator_id, params.redeemerId],
      );
      if (seats.rows.length > 0) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'One of the players already has an active online game.',
        };
      }

      const hostWhite =
        inv.color_preference === 'white'
          ? true
          : inv.color_preference === 'black'
            ? false
            : (params.randomFn ?? Math.random)() < 0.5;

      const game = await this.insertGameAndSeatsInTx(client, {
        whiteId: hostWhite ? inv.creator_id : params.redeemerId,
        blackId: hostWhite ? params.redeemerId : inv.creator_id,
        mode: 'private',
        category: inv.category,
        rated: false,
        baseMs: inv.base_ms,
        incrementMs: inv.increment_ms,
        clockAnchorMs: params.clockAnchorMs,
      });

      await client.query(
        `update chess_private.invitations
         set status = 'consumed', redeemed_by = $2, redeemed_at = now(), game_id = $3
         where id = $1`,
        [inv.id, params.redeemerId, game.gameId],
      );

      return { ok: true, game, invitationId: inv.id };
    });
  }

  async getPublicProfileByHandle(handle: string): Promise<PublicProfileResponse | null> {
    const pRes = await this.pool.query<{
      id: string;
      handle: string;
      display_name: string;
      bio: string;
      created_at: Date;
    }>(
      `select id, handle, display_name, bio, created_at
       from chess_private.profiles
       where handle = $1 and status = 'active'`,
      [handle.toLowerCase()],
    );
    const p = pRes.rows[0];
    if (!p) return null;

    const [rRes, maxRes, statsRes, evRes, recentRes] = await Promise.all([
      this.pool.query<{ category: RatingCategory; rating: number; games_played: number }>(
        'select category, rating, games_played from chess_private.ratings where player_id = $1',
        [p.id],
      ),
      this.pool.query<{ category: RatingCategory; max_rating: number }>(
        'select category, max(rating_after)::integer as max_rating from chess_private.rating_events where player_id = $1 group by category',
        [p.id],
      ),
      this.pool.query<{ total: string; wins: string; draws: string; losses: string }>(
        `select
           count(*)::text as total,
           count(*) filter (where (white_id = $1 and result = '1-0') or (black_id = $1 and result = '0-1'))::text as wins,
           count(*) filter (where result = '1/2-1/2')::text as draws,
           count(*) filter (where (white_id = $1 and result = '0-1') or (black_id = $1 and result = '1-0'))::text as losses
         from chess_private.games
         where status = 'completed' and (white_id = $1 or black_id = $1)`,
        [p.id],
      ),
      this.pool.query<{
        game_id: string;
        category: RatingCategory;
        rating_after: number;
        delta: number;
        created_at: Date;
      }>(
        `select game_id, category, rating_after, delta, created_at
         from chess_private.rating_events
         where player_id = $1
         order by created_at desc
         limit 20`,
        [p.id],
      ),
      this.pool.query<{
        id: string;
        mode: 'public' | 'private';
        rated: boolean;
        category: RatingCategory;
        base_ms: number;
        increment_ms: number;
        white_id: string;
        w_handle: string;
        b_handle: string;
        result: '1-0' | '0-1' | '1/2-1/2' | '*';
        termination: string | null;
        ply: number;
        rating_delta: number | null;
        started_at: Date;
        ended_at: Date | null;
      }>(
        `select g.id, g.mode, g.rated, g.category, g.base_ms, g.increment_ms, g.white_id,
                pw.handle as w_handle, pb.handle as b_handle, g.result, g.termination,
                g.ply, re.delta as rating_delta, g.started_at, g.ended_at
         from chess_private.games g
         join chess_private.profiles pw on pw.id = g.white_id
         join chess_private.profiles pb on pb.id = g.black_id
         left join chess_private.rating_events re on re.game_id = g.id and re.player_id = $1
         where g.status = 'completed' and g.mode = 'public' and (g.white_id = $1 or g.black_id = $1)
         order by g.started_at desc, g.id desc
         limit 10`,
        [p.id],
      ),
    ]);

    const categories: RatingCategory[] = ['bullet', 'blitz', 'rapid'];
    const ratings: CategoryRatingSummary[] = categories.map((cat) => {
      const row = rRes.rows.find((r) => r.category === cat);
      const rating = row?.rating ?? INITIAL_RATING;
      const gamesPlayed = row?.games_played ?? 0;
      const maxFromEvents = maxRes.rows.find((m) => m.category === cat)?.max_rating ?? rating;
      return {
        category: cat,
        rating,
        gamesPlayed,
        provisional: gamesPlayed < 10,
        tier: getRankingTier(rating),
        highestRating: Math.max(rating, maxFromEvents),
      };
    });

    const totalGames = Number.parseInt(statsRes.rows[0]?.total ?? '0', 10);
    const wins = Number.parseInt(statsRes.rows[0]?.wins ?? '0', 10);
    const draws = Number.parseInt(statsRes.rows[0]?.draws ?? '0', 10);
    const losses = Number.parseInt(statsRes.rows[0]?.losses ?? '0', 10);

    return {
      handle: p.handle,
      displayName: p.display_name,
      bio: p.bio,
      createdAt: p.created_at.toISOString(),
      ratings,
      stats: {
        totalGames,
        wins,
        losses,
        draws,
        winPercentage: totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0,
      },
      ratingHistory: evRes.rows.reverse().map((e) => ({
        gameId: e.game_id,
        category: e.category,
        ratingAfter: e.rating_after,
        delta: e.delta,
        createdAt: e.created_at.toISOString(),
      })),
      recentMatches: recentRes.rows.map((m) => {
        const isWhite = m.white_id === p.id;
        const myOutcome: 'win' | 'loss' | 'draw' | 'aborted' =
          m.result === '*'
            ? 'aborted'
            : m.result === '1/2-1/2'
              ? 'draw'
              : (isWhite && m.result === '1-0') || (!isWhite && m.result === '0-1')
                ? 'win'
                : 'loss';
        return {
          gameId: m.id,
          mode: m.mode,
          rated: m.rated,
          category: m.category,
          baseMs: m.base_ms,
          incrementMs: m.increment_ms,
          whiteHandle: m.w_handle,
          blackHandle: m.b_handle,
          opponentHandle: isWhite ? m.b_handle : m.w_handle,
          playerColor: isWhite ? 'w' : 'b',
          myOutcome,
          result: m.result,
          termination: m.termination,
          ply: m.ply,
          moveCount: Math.ceil(m.ply / 2),
          ratingDelta: m.rating_delta,
          startedAt: m.started_at.toISOString(),
          endedAt: m.ended_at ? m.ended_at.toISOString() : null,
        };
      }),
    };
  }

  async updateOwnProfile(
    playerId: string,
    input: ProfileUpdateInput,
  ): Promise<PlayerProfileRecord | null> {
    const res = await this.pool.query<{
      id: string;
      auth_user_id: string;
      handle: string;
      display_name: string;
      bio: string;
      created_at: Date;
      status: 'active' | 'disabled' | 'deleted';
    }>(
      `update chess_private.profiles
       set display_name = $2, bio = $3, updated_at = now()
       where id = $1 and status = 'active'
       returning id, auth_user_id, handle, display_name, bio, created_at, status`,
      [playerId, input.displayName, input.bio],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      authUserId: r.auth_user_id,
      handle: r.handle,
      displayName: r.display_name,
      bio: r.bio,
      createdAt: r.created_at.toISOString(),
      status: r.status,
    };
  }

  async getLeaderboard(params: {
    category: RatingCategory;
    search?: string;
    page: number;
    limit: number;
    viewerId?: string;
  }): Promise<LeaderboardResponse> {
    const searchPattern = params.search?.trim() ? `%${params.search.trim().toLowerCase()}%` : null;
    const offset = (params.page - 1) * params.limit;

    const listRes = await this.pool.query<{
      rank: string;
      player_id: string;
      handle: string;
      display_name: string;
      rating: number;
      games_played: number;
      total_count: string;
    }>(
      `with ranked as (
         select
           row_number() over (order by r.rating desc, r.player_id asc) as rank,
           r.player_id,
           p.handle,
           p.display_name,
           r.rating,
           r.games_played
         from chess_private.ratings r
         join chess_private.profiles p on p.id = r.player_id
         where r.category = $1::chess_private.rating_category
           and r.games_played > 0
           and p.status = 'active'
           and not exists (
             select 1 from chess_private.sanctions s
             where s.player_id = p.id
               and s.kind in ('online_suspension', 'account_ban')
               and s.revoked_at is null
               and (s.ends_at is null or s.ends_at > now())
           )
       ),
       filtered as (
         select * from ranked
         where ($2::text is null or handle like $2)
       )
       select rank::text, player_id, handle, display_name, rating, games_played,
              (select count(*) from filtered)::text as total_count
       from filtered
       order by rank asc
       limit $3 offset $4`,
      [params.category, searchPattern, params.limit, offset],
    );

    let myEntry: LeaderboardEntry | null = null;
    if (params.viewerId) {
      const meRes = await this.pool.query<{
        rank: string;
        handle: string;
        display_name: string;
        rating: number;
        games_played: number;
      }>(
        `with ranked as (
           select
             row_number() over (order by r.rating desc, r.player_id asc) as rank,
             r.player_id,
             p.handle,
             p.display_name,
             r.rating,
             r.games_played
           from chess_private.ratings r
           join chess_private.profiles p on p.id = r.player_id
           where r.category = $1::chess_private.rating_category
             and r.games_played > 0
             and p.status = 'active'
             and not exists (
               select 1 from chess_private.sanctions s
               where s.player_id = p.id
                 and s.kind in ('online_suspension', 'account_ban')
                 and s.revoked_at is null
                 and (s.ends_at is null or s.ends_at > now())
             )
         )
         select rank::text, handle, display_name, rating, games_played
         from ranked
         where player_id = $2`,
        [params.category, params.viewerId],
      );
      const m = meRes.rows[0];
      if (m) {
        myEntry = {
          rank: Number.parseInt(m.rank, 10),
          handle: m.handle,
          displayName: m.display_name,
          rating: m.rating,
          gamesPlayed: m.games_played,
          tier: getRankingTier(m.rating),
          isCurrentUser: true,
        };
      }
    }

    const total = Number.parseInt(listRes.rows[0]?.total_count ?? '0', 10);
    return {
      category: params.category,
      page: params.page,
      limit: params.limit,
      total,
      entries: listRes.rows.map((r) => ({
        rank: Number.parseInt(r.rank, 10),
        handle: r.handle,
        displayName: r.display_name,
        rating: r.rating,
        gamesPlayed: r.games_played,
        tier: getRankingTier(r.rating),
        isCurrentUser: params.viewerId ? r.player_id === params.viewerId : false,
      })),
      myEntry,
    };
  }

  async getMatchHistory(params: HistoryQueryParams): Promise<MatchHistoryResponse> {
    const offset = (params.page - 1) * params.limit;
    const res = await this.pool.query<{
      id: string;
      mode: 'public' | 'private';
      rated: boolean;
      category: RatingCategory;
      base_ms: number;
      increment_ms: number;
      white_id: string;
      w_handle: string;
      b_handle: string;
      result: '1-0' | '0-1' | '1/2-1/2' | '*';
      termination: string | null;
      ply: number;
      rating_delta: number | null;
      started_at: Date;
      ended_at: Date | null;
      total_count: string;
    }>(
      `with base as (
         select g.id, g.mode, g.rated, g.category, g.base_ms, g.increment_ms, g.white_id,
                pw.handle as w_handle, pb.handle as b_handle, g.result, g.termination,
                g.ply, re.delta as rating_delta, g.started_at, g.ended_at
         from chess_private.games g
         join chess_private.profiles pw on pw.id = g.white_id
         join chess_private.profiles pb on pb.id = g.black_id
         left join chess_private.rating_events re on re.game_id = g.id and re.player_id = $1
         where g.status = 'completed'
           and (g.white_id = $1 or g.black_id = $1)
           and ($2::text is null or g.mode::text = $2)
           and ($3::boolean is null or g.rated = $3)
           and ($4::text is null or g.category::text = $4)
           and ($5::text is null or (
             ($5 = 'win' and ((g.white_id = $1 and g.result = '1-0') or (g.black_id = $1 and g.result = '0-1'))) or
             ($5 = 'draw' and g.result = '1/2-1/2') or
             ($5 = 'loss' and ((g.white_id = $1 and g.result = '0-1') or (g.black_id = $1 and g.result = '1-0')))
           ))
       )
       select *, (select count(*) from base)::text as total_count
       from base
       order by started_at desc, id desc
       limit $6 offset $7`,
      [
        params.playerId,
        params.mode ?? null,
        params.rated ?? null,
        params.category ?? null,
        params.resultFilter ?? null,
        params.limit,
        offset,
      ],
    );

    const total = Number.parseInt(res.rows[0]?.total_count ?? '0', 10);
    return {
      page: params.page,
      limit: params.limit,
      total,
      items: res.rows.map((m) => {
        const isWhite = m.white_id === params.playerId;
        const myOutcome: 'win' | 'loss' | 'draw' | 'aborted' =
          m.result === '*'
            ? 'aborted'
            : m.result === '1/2-1/2'
              ? 'draw'
              : (isWhite && m.result === '1-0') || (!isWhite && m.result === '0-1')
                ? 'win'
                : 'loss';
        return {
          gameId: m.id,
          mode: m.mode,
          rated: m.rated,
          category: m.category,
          baseMs: m.base_ms,
          incrementMs: m.increment_ms,
          whiteHandle: m.w_handle,
          blackHandle: m.b_handle,
          opponentHandle: isWhite ? m.b_handle : m.w_handle,
          playerColor: isWhite ? 'w' : 'b',
          myOutcome,
          result: m.result,
          termination: m.termination,
          ply: m.ply,
          moveCount: Math.ceil(m.ply / 2),
          ratingDelta: m.rating_delta,
          startedAt: m.started_at.toISOString(),
          endedAt: m.ended_at ? m.ended_at.toISOString() : null,
        };
      }),
    };
  }

  async getGameReplay(gameId: string, viewerId?: string): Promise<GameSnapshot | null> {
    return this.withTx(async (client) => {
      const game = await this.loadGameInTx(client, gameId);
      if (!game || game.status === 'active') return null;
      if (game.mode === 'private' && viewerId !== game.whiteId && viewerId !== game.blackId) {
        return null;
      }
      const evRes = await client.query<{
        player_id: string;
        rating_before: number;
        rating_after: number;
        delta: number;
      }>(
        'select player_id, rating_before, rating_after, delta from chess_private.rating_events where game_id = $1',
        [gameId],
      );
      let ratingChanges: RatingChanges | undefined;
      if (evRes.rows.length === 2) {
        const w = evRes.rows.find((r) => r.player_id === game.whiteId);
        const b = evRes.rows.find((r) => r.player_id === game.blackId);
        if (w && b) {
          ratingChanges = {
            whiteBefore: w.rating_before,
            whiteAfter: w.rating_after,
            whiteDelta: w.delta,
            blackBefore: b.rating_before,
            blackAfter: b.rating_after,
            blackDelta: b.delta,
          };
        }
      }
      return toGameSnapshot({ ...game, ratingChanges }, Date.now());
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

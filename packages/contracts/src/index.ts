import { z } from 'zod';

/**
 * Supported competitive time control categories per GAME_STATE.md.
 */
export const RatingCategorySchema = z.enum(['bullet', 'blitz', 'rapid']);
export type RatingCategory = z.infer<typeof RatingCategorySchema>;

export const TimeControlPresetIdSchema = z.enum(['bullet_1_0', 'blitz_3_2', 'rapid_10_0']);
export type TimeControlPresetId = z.infer<typeof TimeControlPresetIdSchema>;

export interface TimeControlPreset {
  readonly id: TimeControlPresetId;
  readonly category: RatingCategory;
  readonly label: string;
  readonly accessibleLabel: string;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly publicQueueEnabledByDefault: boolean;
}

/**
 * Single source of truth for approved MVP time controls (GAME_STATE.md §5).
 */
export const TIME_CONTROL_PRESETS: Record<TimeControlPresetId, TimeControlPreset> = {
  bullet_1_0: {
    id: 'bullet_1_0',
    category: 'bullet',
    label: '1 + 0',
    accessibleLabel: '1 minute plus 0 seconds per move',
    baseMs: 60_000,
    incrementMs: 0,
    publicQueueEnabledByDefault: false,
  },
  blitz_3_2: {
    id: 'blitz_3_2',
    category: 'blitz',
    label: '3 + 2',
    accessibleLabel: '3 minutes plus 2 seconds per move',
    baseMs: 180_000,
    incrementMs: 2_000,
    publicQueueEnabledByDefault: false,
  },
  rapid_10_0: {
    id: 'rapid_10_0',
    category: 'rapid',
    label: '10 + 0',
    accessibleLabel: '10 minutes plus 0 seconds per move',
    baseMs: 600_000,
    incrementMs: 0,
    publicQueueEnabledByDefault: true,
  },
};

export const PromotionPieceSchema = z.enum(['q', 'r', 'b', 'n']);
export type PromotionPiece = z.infer<typeof PromotionPieceSchema>;

export const SquareSchema = z.string().regex(/^[a-h][1-8]$/, 'Invalid algebraic square');
export type Square = z.infer<typeof SquareSchema>;

export const ApiErrorCodeSchema = z.enum([
  'ILLEGAL_MOVE',
  'NOT_YOUR_TURN',
  'STALE_VERSION',
  'GAME_ENDED',
  'NOT_STARTED',
  'INVALID_CLAIM',
  'NOT_AUTHORIZED',
  'RATE_LIMITED',
  'TEMPORARILY_UNAVAILABLE',
  'VALIDATION_ERROR',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string().min(1).max(300),
    correlationId: z.string().min(1).max(100).optional(),
  }),
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

/**
 * Browser-safe public environment schema (no secrets allowed).
 */
export const WebPublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3001'),
  NEXT_PUBLIC_SOCKET_URL: z.string().url().default('http://localhost:3001'),
});
export type WebPublicEnv = z.infer<typeof WebPublicEnvSchema>;

// ---------------------------------------------------------------------------
// Gate G3: Matchmaking & Authoritative Multiplayer Transport Contracts
// ---------------------------------------------------------------------------

export const QueueJoinSchema = z.strictObject({
  presetId: TimeControlPresetIdSchema,
  rated: z.boolean().default(false),
});
export type QueueJoinInput = z.infer<typeof QueueJoinSchema>;

export const MatchReadySchema = z.strictObject({
  reservationId: z.uuid(),
  ready: z.boolean(),
});
export type MatchReadyInput = z.infer<typeof MatchReadySchema>;

/**
 * Authoritative move intent schema (GAME_STATE.md §6).
 * Uses `expectedVersion` rather than deprecated `expectedSeq`.
 */
export const MoveIntentSchema = z.strictObject({
  gameId: z.uuid(),
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  from: SquareSchema,
  to: SquareSchema,
  promotion: PromotionPieceSchema.nullable().optional(),
});
export type MoveIntent = z.infer<typeof MoveIntentSchema>;

export const GameResignSchema = z.strictObject({
  gameId: z.uuid(),
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
});
export type GameResignInput = z.infer<typeof GameResignSchema>;

export const GameDrawOfferSchema = z.strictObject({
  gameId: z.uuid(),
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
});
export type GameDrawOfferInput = z.infer<typeof GameDrawOfferSchema>;

export const GameDrawResponseSchema = z.strictObject({
  gameId: z.uuid(),
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  accept: z.boolean(),
});
export type GameDrawResponseInput = z.infer<typeof GameDrawResponseSchema>;

export const GameDrawClaimSchema = z.strictObject({
  gameId: z.uuid(),
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  intendedMove: z
    .strictObject({
      from: SquareSchema,
      to: SquareSchema,
      promotion: PromotionPieceSchema.nullable().optional(),
    })
    .optional(),
});
export type GameDrawClaimInput = z.infer<typeof GameDrawClaimSchema>;

export const GameResumeSchema = z.strictObject({
  gameId: z.uuid(),
});
export type GameResumeInput = z.infer<typeof GameResumeSchema>;

export const GameRematchSchema = z.strictObject({
  gameId: z.uuid(),
});
export type GameRematchInput = z.infer<typeof GameRematchSchema>;

export const SnapshotPlayerSchema = z.object({
  id: z.uuid(),
  handle: z.string().min(1).max(24),
  displayName: z.string().min(1).max(50),
});
export type SnapshotPlayer = z.infer<typeof SnapshotPlayerSchema>;

export const SnapshotMoveSchema = z.object({
  ply: z.number().int().positive(),
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
  san: z.string().min(1).max(20),
  fenAfter: z.string().min(1).max(200),
  whiteMs: z.number().int().nonnegative(),
  blackMs: z.number().int().nonnegative(),
});
export type SnapshotMove = z.infer<typeof SnapshotMoveSchema>;

export const RatingChangesSchema = z.object({
  whiteBefore: z.number().int().nonnegative(),
  whiteAfter: z.number().int().nonnegative(),
  whiteDelta: z.number().int(),
  blackBefore: z.number().int().nonnegative(),
  blackAfter: z.number().int().nonnegative(),
  blackDelta: z.number().int(),
});
export type RatingChanges = z.infer<typeof RatingChangesSchema>;

export const GameSnapshotSchema = z.object({
  gameId: z.uuid(),
  version: z.number().int().nonnegative(),
  ply: z.number().int().nonnegative(),
  mode: z.enum(['public', 'private']),
  category: RatingCategorySchema,
  rated: z.boolean(),
  status: z.enum(['active', 'completed', 'aborted']),
  white: SnapshotPlayerSchema,
  black: SnapshotPlayerSchema,
  initialFen: z.string().min(1).max(200),
  currentFen: z.string().min(1).max(200),
  moves: z.array(SnapshotMoveSchema),
  baseMs: z.number().int().positive(),
  incrementMs: z.number().int().nonnegative(),
  whiteMs: z.number().int().nonnegative(),
  blackMs: z.number().int().nonnegative(),
  activeColor: z.enum(['w', 'b']).nullable(),
  serverTimeMs: z.number().int().nonnegative(),
  clockAnchorMs: z.number().int().nonnegative().nullable(),
  pendingDrawBy: z.uuid().nullable(),
  result: z.enum(['1-0', '0-1', '1/2-1/2', '*']).nullable(),
  termination: z.string().nullable(),
  ratingChanges: RatingChangesSchema.optional(),
});
export type GameSnapshot = z.infer<typeof GameSnapshotSchema>;

// ---------------------------------------------------------------------------
// Gate G4: Private Invitations, Profiles, Ratings, Leaderboards & History
// ---------------------------------------------------------------------------

export const ColorPreferenceSchema = z.enum(['white', 'black', 'random']);
export type ColorPreference = z.infer<typeof ColorPreferenceSchema>;

export const CreateInvitationSchema = z.strictObject({
  presetId: TimeControlPresetIdSchema,
  colorPreference: ColorPreferenceSchema.default('random'),
});
export type CreateInvitationInput = z.infer<typeof CreateInvitationSchema>;

export interface InvitationMetadata {
  readonly invitationId: string;
  readonly hostHandle: string;
  readonly hostDisplayName: string;
  readonly category: RatingCategory;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly colorPreference: ColorPreference;
  readonly status: 'open' | 'consumed' | 'cancelled' | 'expired';
  readonly expiresAtMs: number;
  readonly gameId: string | null;
}

export const ProfileUpdateSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(50),
  bio: z.string().trim().max(300).default(''),
});
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateSchema>;

export type RankingTier =
  'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master' | 'Legend';

export interface CategoryRatingSummary {
  readonly category: RatingCategory;
  readonly rating: number;
  readonly gamesPlayed: number;
  readonly provisional: boolean;
  readonly tier: RankingTier;
  readonly highestRating: number;
}

export interface RatingHistoryPoint {
  readonly gameId: string;
  readonly category: RatingCategory;
  readonly ratingAfter: number;
  readonly delta: number;
  readonly createdAt: string;
}

export interface MatchHistoryItem {
  readonly gameId: string;
  readonly mode: 'public' | 'private';
  readonly rated: boolean;
  readonly category: RatingCategory;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly whiteHandle: string;
  readonly blackHandle: string;
  readonly opponentHandle: string;
  readonly playerColor: 'w' | 'b' | null;
  readonly myOutcome: 'win' | 'loss' | 'draw' | 'aborted';
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*';
  readonly termination: string | null;
  readonly ply: number;
  readonly moveCount: number;
  readonly ratingDelta: number | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

export interface PublicProfileResponse {
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string;
  readonly createdAt: string;
  readonly ratings: readonly CategoryRatingSummary[];
  readonly stats: {
    readonly totalGames: number;
    readonly wins: number;
    readonly losses: number;
    readonly draws: number;
    readonly winPercentage: number;
  };
  readonly ratingHistory: readonly RatingHistoryPoint[];
  readonly recentMatches: readonly MatchHistoryItem[];
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly handle: string;
  readonly displayName: string;
  readonly rating: number;
  readonly gamesPlayed: number;
  readonly tier: RankingTier;
  readonly isCurrentUser?: boolean;
}

export interface LeaderboardResponse {
  readonly category: RatingCategory;
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly entries: readonly LeaderboardEntry[];
  readonly myEntry?: LeaderboardEntry | null;
}

export interface MatchHistoryResponse {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly items: readonly MatchHistoryItem[];
}

export type CommandAck =
  | {
      readonly ok: true;
      readonly commandId?: string;
      readonly version?: number;
      readonly snapshot?: GameSnapshot;
    }
  | {
      readonly ok: false;
      readonly commandId?: string;
      readonly code: ApiErrorCode;
      readonly message: string;
      readonly snapshot?: GameSnapshot;
    };

export interface QueueStatusEvent {
  readonly state: 'idle' | 'queued' | 'reserved' | 'matched' | 'cancelled';
  readonly presetId?: TimeControlPresetId;
  readonly rated?: boolean;
  readonly joinedAtMs?: number;
  readonly reason?: string;
}

export interface MatchReservationEvent {
  readonly reservationId: string;
  readonly presetId: TimeControlPresetId;
  readonly rated: boolean;
  readonly expiresAtMs: number;
  readonly opponentHandle: string;
  readonly yourColor: 'w' | 'b';
}

export interface QueueConfigResponse {
  readonly enabledPresets: readonly TimeControlPresetId[];
  readonly rankedEnabled: boolean;
  readonly maxActiveGames: number;
  readonly activeGamesCount: number;
  readonly maintenanceMode?: boolean;
  readonly registrationEnabled?: boolean;
}

// ---------------------------------------------------------------------------
// Gate G5: RBAC, Reporting, Moderation, Anti-Cheat & System Settings
// ---------------------------------------------------------------------------

export type StaffRole = 'player' | 'moderator' | 'admin';

export const ReportCategorySchema = z.enum([
  'suspected_cheating',
  'inappropriate_profile',
  'harassment',
  'rating_manipulation',
  'intentional_abandonment',
  'other',
]);
export type ReportCategory = z.infer<typeof ReportCategorySchema>;

export const CreateReportSchema = z.strictObject({
  targetHandle: z.string().trim().min(3).max(24),
  gameId: z.uuid().optional(),
  category: ReportCategorySchema,
  description: z.string().trim().min(5).max(1000),
});
export type CreateReportInput = z.infer<typeof CreateReportSchema>;

export const SanctionKindSchema = z.enum(['warning', 'online_suspension', 'account_ban']);
export type SanctionKind = z.infer<typeof SanctionKindSchema>;

export const CreateSanctionSchema = z.strictObject({
  playerId: z.uuid(),
  kind: SanctionKindSchema,
  reason: z.string().trim().min(3).max(1000),
  endsAt: z.string().datetime().optional(),
  reportId: z.uuid().optional(),
});
export type CreateSanctionInput = z.infer<typeof CreateSanctionSchema>;

export const RevokeSanctionSchema = z.strictObject({
  reason: z.string().trim().min(3).max(1000),
});

export const ResolveReportSchema = z.strictObject({
  status: z.enum(['reviewing', 'resolved', 'dismissed']),
  moderatorNotes: z.string().trim().max(2000).default(''),
  reason: z.string().trim().min(3).max(1000),
  sanction: z
    .strictObject({
      kind: SanctionKindSchema,
      endsAt: z.string().datetime().optional(),
    })
    .optional(),
});
export type ResolveReportInput = z.infer<typeof ResolveReportSchema>;

export const SystemSettingsUpdateSchema = z.strictObject({
  maintenanceMode: z.boolean().optional(),
  registrationEnabled: z.boolean().optional(),
  maxActiveGames: z.number().int().min(1).max(200).optional(),
  enabledPresets: z.array(TimeControlPresetIdSchema).min(1).optional(),
  rankedEnabled: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500),
});
export type SystemSettingsUpdateInput = z.infer<typeof SystemSettingsUpdateSchema>;

export interface SystemSettingsState {
  readonly maintenanceMode: boolean;
  readonly registrationEnabled: boolean;
  readonly maxActiveGames: number;
  readonly enabledPresets: readonly TimeControlPresetId[];
  readonly rankedEnabled: boolean;
  readonly updatedAt: string;
}

export type FairPlayIndicator =
  | 'invalid_move_burst'
  | 'duplicate_command_abuse'
  | 'unauthorized_action'
  | 'rapid_abandonment'
  | 'rating_manipulation_pattern'
  | 'suspicious_streak';

export const ReviewFairPlayFlagSchema = z.strictObject({
  status: z.enum(['reviewed', 'dismissed']),
  reason: z.string().trim().min(3).max(500),
});

export interface FairPlayFlagItem {
  readonly id: string;
  readonly playerId: string;
  readonly playerHandle: string;
  readonly gameId: string | null;
  readonly indicator: FairPlayIndicator;
  readonly severity: 'low' | 'medium' | 'high';
  readonly details: Record<string, unknown>;
  readonly status: 'open' | 'reviewed' | 'dismissed';
  readonly createdAt: string;
}

export interface AdminOverviewResponse {
  readonly totalUsers: number;
  readonly activeUsers: number;
  readonly activeMatches: number;
  readonly completedMatches: number;
  readonly rankedMatches: number;
  readonly casualMatches: number;
  readonly privateMatches: number;
  readonly pendingReports: number;
  readonly openFairPlayFlags: number;
  readonly suspendedAccounts: number;
  readonly serverHealth: {
    readonly status: 'ok';
    readonly uptimeMs: number;
    readonly memoryRssMb: number;
    readonly heapUsedMb: number;
    readonly persistenceMode: 'memory' | 'postgres';
  };
  readonly databaseMetrics: {
    readonly totalGamesRows: number;
    readonly totalMovesRows: number;
    readonly totalProfilesRows: number;
  };
  readonly settings: SystemSettingsState;
}

export interface AdminSanctionItem {
  readonly id: string;
  readonly playerId: string;
  readonly kind: SanctionKind;
  readonly reason: string;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly revokedAt: string | null;
}

export interface AdminUserSummary {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly status: 'active' | 'disabled' | 'deleted';
  readonly staffRole: StaffRole;
  readonly activeSanction: SanctionKind | null;
  readonly totalGames: number;
  readonly createdAt: string;
}

export interface AdminUserDetailResponse {
  readonly user: AdminUserSummary;
  readonly bio: string;
  readonly ratings: readonly CategoryRatingSummary[];
  readonly sanctions: readonly AdminSanctionItem[];
  readonly recentMatches: readonly MatchHistoryItem[];
  readonly ratingHistory: readonly RatingHistoryPoint[];
  readonly fairPlayFlags: readonly FairPlayFlagItem[];
}

export interface AdminReportItem {
  readonly id: string;
  readonly reporterHandle: string;
  readonly targetId: string;
  readonly targetHandle: string;
  readonly gameId: string | null;
  readonly category: string;
  readonly description: string;
  readonly status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  readonly moderatorNotes: string;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
}

export interface AdminMatchItem {
  readonly gameId: string;
  readonly whiteHandle: string;
  readonly blackHandle: string;
  readonly mode: 'public' | 'private';
  readonly category: RatingCategory;
  readonly rated: boolean;
  readonly status: 'active' | 'completed' | 'aborted';
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*' | null;
  readonly termination: string | null;
  readonly ply: number;
  readonly flagCount: number;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

export interface AdminAuditItem {
  readonly id: string;
  readonly actorHandle: string;
  readonly targetHandle: string | null;
  readonly action: string;
  readonly reason: string;
  readonly createdAt: string;
}

import { Chess, type PieceSymbol, type Color, type Square as ChessSquare } from 'chess.js';
import type { PromotionPiece, Square } from '@chessmuse/contracts';

export {
  INITIAL_RATING,
  ELO_K_FACTOR,
  MIN_RATING,
  ELO_ALGORITHM_VERSION,
  getRankingTier,
  computeEloExpectedScore,
  computeEloDelta,
  computeMatchRatingUpdates,
  isEligibleForRatedUpdate,
  type RankingTier,
  type RatedMatchUpdate,
} from './rating.js';

/**
 * Standard starting position FEN (GAME_STATE.md §4).
 */
export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type TerminationReason =
  | 'checkmate'
  | 'resign'
  | 'timeout'
  | 'timeout_insufficient_mating_material'
  | 'stalemate'
  | 'dead_position'
  | 'draw_agreement'
  | 'threefold_claim'
  | 'fifty_move_claim'
  | 'fivefold'
  | 'seventyfive_move';

export type GameResultCode = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface MoveInput {
  readonly from: Square;
  readonly to: Square;
  readonly promotion?: PromotionPiece | null;
}

export interface RecordedMove {
  readonly ply: number;
  readonly uci: string;
  readonly san: string;
  readonly fenAfter: string;
  readonly color: Color;
  readonly captured?: PieceSymbol;
}

export interface CapturedPiecesSummary {
  /** Pieces captured by White (black pieces removed from board). */
  readonly byWhite: readonly PieceSymbol[];
  /** Pieces captured by Black (white pieces removed from board). */
  readonly byBlack: readonly PieceSymbol[];
  /** Positive means White is ahead in material; negative means Black is ahead. */
  readonly materialBalance: number;
}

export interface DrawClaimEligibility {
  readonly threefoldCurrent: boolean;
  readonly fiftyMoveCurrent: boolean;
  readonly canClaim: boolean;
}

export interface MoveValidationSuccess {
  readonly ok: true;
  readonly move: RecordedMove;
  readonly turnAfter: Color;
  readonly isCheck: boolean;
  readonly terminalResult: {
    readonly result: Exclude<GameResultCode, '*'>;
    readonly termination: TerminationReason;
  } | null;
}

export interface MoveValidationFailure {
  readonly ok: false;
  readonly reason: 'ILLEGAL_MOVE' | 'PROMOTION_REQUIRED';
}

export type MoveValidationResult = MoveValidationSuccess | MoveValidationFailure;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Reconstructs a Chess instance by replaying UCI moves from the initial FEN.
 */
export function replayUciHistory(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): Chess {
  const chess = new Chess(initialFen);
  for (const uci of uciHistory) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci.slice(4, 5) : undefined;
    chess.move({ from, to, promotion });
  }
  return chess;
}

/**
 * Extracts a canonical repetition key: piece placement, active color, castling rights,
 * and en passant target only when a legal en passant capture is actually available (GAME_STATE.md §4).
 */
export function getRepetitionKey(chess: Chess): string {
  const parts = chess.fen().split(' ');
  const placement = parts[0] ?? '';
  const turn = parts[1] ?? 'w';
  const castling = parts[2] ?? '-';
  const epSquare = parts[3] ?? '-';

  let legalEp = '-';
  if (epSquare !== '-') {
    const hasEpCapture = chess.moves({ verbose: true }).some((m) => m.isEnPassant());
    if (hasEpCapture) {
      legalEp = epSquare;
    }
  }

  return `${placement} ${turn} ${castling} ${legalEp}`;
}

/**
 * Parses the halfmove clock (for 50-move and 75-move rules) from a FEN string.
 */
export function getHalfmoveClock(fen: string): number {
  const parts = fen.split(' ');
  const parsed = Number.parseInt(parts[4] ?? '0', 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

interface SideMaterial {
  pawns: number;
  knights: number;
  bishopsLight: number;
  bishopsDark: number;
  rooks: number;
  queens: number;
}

function summarizeMaterial(chess: Chess): { w: SideMaterial; b: SideMaterial } {
  const createEmpty = (): SideMaterial => ({
    pawns: 0,
    knights: 0,
    bishopsLight: 0,
    bishopsDark: 0,
    rooks: 0,
    queens: 0,
  });

  const w = createEmpty();
  const b = createEmpty();
  const board = chess.board();

  for (let r = 0; r < 8; r += 1) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < 8; c += 1) {
      const piece = row[c];
      if (!piece) continue;
      const target = piece.color === 'w' ? w : b;
      switch (piece.type) {
        case 'p':
          target.pawns += 1;
          break;
        case 'n':
          target.knights += 1;
          break;
        case 'b': {
          const isLight = (r + c) % 2 === 0;
          if (isLight) target.bishopsLight += 1;
          else target.bishopsDark += 1;
          break;
        }
        case 'r':
          target.rooks += 1;
          break;
        case 'q':
          target.queens += 1;
          break;
        case 'k':
          break;
      }
    }
  }

  return { w, b };
}

/**
 * Symmetric dead-position adjudication: neither player can checkmate by any legal sequence.
 * Handles K vs K, K+N vs K, K+B vs K, and any K+B* vs K+B* where all bishops share one square color.
 */
export function isDeadPosition(chess: Chess): boolean {
  if (chess.isInsufficientMaterial()) {
    return true;
  }

  const { w, b } = summarizeMaterial(chess);
  const totalPawnsRooksQueens = w.pawns + w.rooks + w.queens + b.pawns + b.rooks + b.queens;
  if (totalPawnsRooksQueens > 0) {
    return false;
  }

  const totalKnights = w.knights + b.knights;
  const totalLightBishops = w.bishopsLight + b.bishopsLight;
  const totalDarkBishops = w.bishopsDark + b.bishopsDark;

  if (totalKnights === 0 && (totalLightBishops === 0 || totalDarkBishops === 0)) {
    return true;
  }

  return false;
}

/**
 * Timeout possible-mate check (GAME_STATE.md §5):
 * Returns true if `attacker` can possibly deliver checkmate by some legal sequence of moves
 * (including cooperative opponent play).
 */
export function canSidePossiblyMate(chess: Chess, attacker: Color): boolean {
  const { w, b } = summarizeMaterial(chess);
  const own = attacker === 'w' ? w : b;
  const opp = attacker === 'w' ? b : w;

  if (own.pawns > 0 || own.rooks > 0 || own.queens > 0) {
    return true;
  }

  const ownBishops = own.bishopsLight + own.bishopsDark;
  const oppHasNonKingMaterial =
    opp.pawns + opp.knights + opp.bishopsLight + opp.bishopsDark + opp.rooks + opp.queens > 0;

  // King alone cannot checkmate regardless of opponent material.
  if (own.knights === 0 && ownBishops === 0) {
    return false;
  }

  // Opposite-colored bishops, bishop+knight, or 2+ knights can mate even a lone king.
  if (own.bishopsLight > 0 && own.bishopsDark > 0) return true;
  if (ownBishops > 0 && own.knights > 0) return true;
  if (own.knights >= 2) return true;

  // Single knight can mate if opponent has any non-king piece/pawn (except lone king).
  if (own.knights === 1 && ownBishops === 0) {
    return oppHasNonKingMaterial;
  }

  // Single-color bishop(s) only: can mate if opponent has a knight, pawn, or opposite-color bishop/rook/queen.
  if (ownBishops >= 1 && own.knights === 0) {
    const oppHasOppositeBishop =
      (own.bishopsLight > 0 && opp.bishopsDark > 0) ||
      (own.bishopsDark > 0 && opp.bishopsLight > 0);
    return opp.pawns > 0 || opp.knights > 0 || opp.rooks > 0 || oppHasOppositeBishop;
  }

  return false;
}

/**
 * Computes position repetition counts for the initial position and every move in `uciHistory`.
 */
export function getPositionCounts(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): Map<string, number> {
  const counts = new Map<string, number>();
  const chess = new Chess(initialFen);
  const increment = (key: string) => {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };

  increment(getRepetitionKey(chess));
  for (const uci of uciHistory) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci.slice(4, 5) : undefined;
    chess.move({ from, to, promotion });
    increment(getRepetitionKey(chess));
  }

  return counts;
}

/**
 * Checks whether the current position qualifies for a claimable threefold or 50-move draw.
 */
export function getDrawClaimEligibility(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): DrawClaimEligibility {
  const counts = getPositionCounts(uciHistory, initialFen);
  const chess = replayUciHistory(uciHistory, initialFen);
  const currentKey = getRepetitionKey(chess);
  const threefoldCurrent = (counts.get(currentKey) ?? 0) >= 3;
  const fiftyMoveCurrent = getHalfmoveClock(chess.fen()) >= 100;

  return {
    threefoldCurrent,
    fiftyMoveCurrent,
    canClaim: threefoldCurrent || fiftyMoveCurrent,
  };
}

/**
 * Evaluates whether an intended legal move establishes a claimable threefold or 50-move draw
 * without mutating the live game history (GAME_STATE.md §4.1).
 */
export function canClaimDrawWithIntendedMove(
  uciHistory: readonly string[],
  move: MoveInput,
  initialFen: string = STANDARD_START_FEN,
): 'threefold_claim' | 'fifty_move_claim' | null {
  const counts = getPositionCounts(uciHistory, initialFen);
  const chess = replayUciHistory(uciHistory, initialFen);

  try {
    chess.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion ?? undefined,
    });
  } catch {
    return null;
  }

  // Checkmate takes precedence over draw claims.
  if (chess.isCheckmate()) {
    return null;
  }

  const nextKey = getRepetitionKey(chess);
  if ((counts.get(nextKey) ?? 0) + 1 >= 3) {
    return 'threefold_claim';
  }
  if (getHalfmoveClock(chess.fen()) >= 100) {
    return 'fifty_move_claim';
  }
  return null;
}

/**
 * Returns legal destination squares from `from` in the current position.
 */
export function getLegalDestinations(
  uciHistory: readonly string[],
  from: Square,
  initialFen: string = STANDARD_START_FEN,
): Square[] {
  const chess = replayUciHistory(uciHistory, initialFen);
  const moves = chess.moves({ square: from as ChessSquare, verbose: true });
  return Array.from(new Set(moves.map((m) => m.to as Square)));
}

/**
 * Checks if moving from `from` to `to` is a legal pawn promotion requiring a piece choice.
 */
export function requiresPromotionChoice(
  uciHistory: readonly string[],
  from: Square,
  to: Square,
  initialFen: string = STANDARD_START_FEN,
): boolean {
  const chess = replayUciHistory(uciHistory, initialFen);
  const moves = chess.moves({ square: from as ChessSquare, verbose: true });
  return moves.some((m) => m.to === to && m.isPromotion());
}

/**
 * Validates and applies a single move on an explicit UCI-reconstructed board.
 * Enforces automatic terminal adjudication in GAME_STATE.md §4.1 priority order:
 * checkmate -> stalemate -> dead position -> fivefold repetition -> 75-move rule.
 */
export function validateAndApplyMove(
  uciHistory: readonly string[],
  move: MoveInput,
  initialFen: string = STANDARD_START_FEN,
): MoveValidationResult {
  const counts = getPositionCounts(uciHistory, initialFen);
  const chess = replayUciHistory(uciHistory, initialFen);

  const verboseMoves = chess.moves({ square: move.from as ChessSquare, verbose: true });
  const needsPromotion = verboseMoves.some((m) => m.to === move.to && m.isPromotion());
  if (needsPromotion && !move.promotion) {
    return {
      ok: false,
      reason: 'PROMOTION_REQUIRED',
    };
  }

  try {
    const applied = chess.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion ?? undefined,
    });

    const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
    const fenAfter = chess.fen();
    const nextKey = getRepetitionKey(chess);
    const nextCount = (counts.get(nextKey) ?? 0) + 1;

    let terminalResult: MoveValidationSuccess['terminalResult'] = null;
    if (chess.isCheckmate()) {
      terminalResult = {
        result: applied.color === 'w' ? '1-0' : '0-1',
        termination: 'checkmate',
      };
    } else if (chess.isStalemate()) {
      terminalResult = {
        result: '1/2-1/2',
        termination: 'stalemate',
      };
    } else if (isDeadPosition(chess)) {
      terminalResult = {
        result: '1/2-1/2',
        termination: 'dead_position',
      };
    } else if (nextCount >= 5) {
      terminalResult = {
        result: '1/2-1/2',
        termination: 'fivefold',
      };
    } else if (getHalfmoveClock(fenAfter) >= 150) {
      terminalResult = {
        result: '1/2-1/2',
        termination: 'seventyfive_move',
      };
    }

    return {
      ok: true,
      move: {
        ply: uciHistory.length + 1,
        uci,
        san: applied.san,
        fenAfter,
        color: applied.color,
        captured: applied.captured,
      },
      turnAfter: chess.turn(),
      isCheck: chess.inCheck(),
      terminalResult,
    };
  } catch {
    return {
      ok: false,
      reason: 'ILLEGAL_MOVE',
    };
  }
}

/**
 * Computes captured pieces and material advantage from UCI move history.
 */
export function getCapturedPieces(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): CapturedPiecesSummary {
  const chess = replayUciHistory(uciHistory, initialFen);
  const verboseHistory = chess.history({ verbose: true });
  const byWhite: PieceSymbol[] = [];
  const byBlack: PieceSymbol[] = [];
  let materialBalance = 0;

  for (const m of verboseHistory) {
    if (!m.captured) continue;
    if (m.color === 'w') {
      byWhite.push(m.captured);
      materialBalance += PIECE_VALUES[m.captured];
    } else {
      byBlack.push(m.captured);
      materialBalance -= PIECE_VALUES[m.captured];
    }
  }

  const sortOrder: Record<PieceSymbol, number> = { q: 0, r: 1, b: 2, n: 3, p: 4, k: 5 };
  byWhite.sort((a, b) => sortOrder[a] - sortOrder[b]);
  byBlack.sort((a, b) => sortOrder[a] - sortOrder[b]);

  return {
    byWhite,
    byBlack,
    materialBalance,
  };
}

/**
 * Finds the square of the king currently in check, or null if not in check.
 */
export function getCheckedKingSquare(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): Square | null {
  const chess = replayUciHistory(uciHistory, initialFen);
  if (!chess.inCheck()) return null;

  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < 8; c += 1) {
      const piece = row[c];
      if (piece && piece.type === 'k' && piece.color === turn) {
        const file = String.fromCharCode('a'.charCodeAt(0) + c);
        const rank = String(8 - r);
        return `${file}${rank}` as Square;
      }
    }
  }
  return null;
}

export interface PgnMetadata {
  readonly event?: string;
  readonly white: string;
  readonly black: string;
  readonly result: GameResultCode;
  readonly timeControl?: string;
  readonly date?: string;
}

/**
 * Generates standard PGN from canonical UCI history and metadata.
 */
export function buildPgn(
  uciHistory: readonly string[],
  metadata: PgnMetadata,
  initialFen: string = STANDARD_START_FEN,
): string {
  const chess = replayUciHistory(uciHistory, initialFen);
  chess.header(
    'Event',
    metadata.event ?? 'ChessMuse Local Match',
    'Site',
    'ChessMuse Local',
    'Date',
    metadata.date ?? new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    'White',
    metadata.white,
    'Black',
    metadata.black,
    'Result',
    metadata.result,
  );
  if (metadata.timeControl) {
    chess.header('TimeControl', metadata.timeControl);
  }
  return chess.pgn();
}

/**
 * Resolves timeout adjudication for the timed-out side (`timedOutSide`) per GAME_STATE.md §5.
 */
export function resolveTimeoutResult(
  uciHistory: readonly string[],
  timedOutSide: Color,
  initialFen: string = STANDARD_START_FEN,
): {
  result: Exclude<GameResultCode, '*'>;
  termination: 'timeout' | 'timeout_insufficient_mating_material';
} {
  const chess = replayUciHistory(uciHistory, initialFen);
  const opponent: Color = timedOutSide === 'w' ? 'b' : 'w';
  if (!canSidePossiblyMate(chess, opponent)) {
    return {
      result: '1/2-1/2',
      termination: 'timeout_insufficient_mating_material',
    };
  }
  return {
    result: opponent === 'w' ? '1-0' : '0-1',
    termination: 'timeout',
  };
}

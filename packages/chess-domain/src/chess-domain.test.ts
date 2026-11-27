import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  buildPgn,
  canClaimDrawWithIntendedMove,
  canSidePossiblyMate,
  getCapturedPieces,
  getCheckedKingSquare,
  getDrawClaimEligibility,
  getRepetitionKey,
  isDeadPosition,
  resolveTimeoutResult,
  STANDARD_START_FEN,
  validateAndApplyMove,
} from './index.js';

describe('@chessmuse/chess-domain', () => {
  it('accepts a legal opening move and rejects an illegal jump', () => {
    const legal = validateAndApplyMove([], { from: 'e2', to: 'e4' });
    expect(legal.ok).toBe(true);
    if (legal.ok) {
      expect(legal.move.san).toBe('e4');
      expect(legal.move.uci).toBe('e2e4');
      expect(legal.turnAfter).toBe('b');
      expect(legal.terminalResult).toBeNull();
    }

    const illegal = validateAndApplyMove([], { from: 'e2', to: 'e5' });
    expect(illegal).toEqual({ ok: false, reason: 'ILLEGAL_MOVE' });
  });

  it('computes canonical repetition keys distinguishing legal vs pseudo en passant', () => {
    const chess = new Chess(STANDARD_START_FEN);
    chess.move('e4');
    expect(getRepetitionKey(chess).endsWith(' -')).toBe(true);

    // After 1. e4 a6 2. e5 d5, White has a legal en passant capture exd6.
    chess.move('a6');
    chess.move('e5');
    chess.move('d5');
    expect(getRepetitionKey(chess).endsWith(' d6')).toBe(true);
  });

  it('enforces castling through check rejection and legal castling', () => {
    // White king e1, rook h1, black bishop a6 attacking f1 -> castling O-O illegal
    const blockedCastleFen = '4k3/8/b7/8/8/8/8/4K2R w K - 0 1';
    const illegalCastle = validateAndApplyMove([], { from: 'e1', to: 'g1' }, blockedCastleFen);
    expect(illegalCastle).toEqual({ ok: false, reason: 'ILLEGAL_MOVE' });

    // Without bishop on a6, O-O is legal
    const openCastleFen = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
    const legalCastle = validateAndApplyMove([], { from: 'e1', to: 'g1' }, openCastleFen);
    expect(legalCastle.ok).toBe(true);
    if (legalCastle.ok) {
      expect(legalCastle.move.san).toBe('O-O');
    }
  });

  it('supports all four promotion choices and rejects missing promotion choice', () => {
    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const missing = validateAndApplyMove([], { from: 'a7', to: 'a8' }, promoFen);
    expect(missing).toEqual({ ok: false, reason: 'PROMOTION_REQUIRED' });

    for (const promo of ['q', 'r', 'b', 'n'] as const) {
      const res = validateAndApplyMove([], { from: 'a7', to: 'a8', promotion: promo }, promoFen);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.move.uci).toBe(`a7a8${promo}`);
      }
    }
  });

  it('detects checkmate (Fools Mate) and checked king square', () => {
    const history = ['f2f3', 'e7e5', 'g2g4'];
    const mate = validateAndApplyMove(history, { from: 'd8', to: 'h4' });
    expect(mate.ok).toBe(true);
    if (mate.ok) {
      expect(mate.move.san).toBe('Qh4#');
      expect(mate.isCheck).toBe(true);
      expect(mate.terminalResult).toEqual({ result: '0-1', termination: 'checkmate' });
    }
    expect(getCheckedKingSquare([...history, 'd8h4'])).toBe('e1');
  });

  it('detects stalemate', () => {
    const preStalemateFen = '7k/5K2/8/8/8/8/6Q1/8 w - - 0 1';
    const res = validateAndApplyMove([], { from: 'g2', to: 'g6' }, preStalemateFen);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.terminalResult).toEqual({ result: '1/2-1/2', termination: 'stalemate' });
    }
  });

  it('detects threefold claim, fivefold automatic draw, and intended-move claim', () => {
    const loop = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'];
    // Position before f6g8? Let's check: initial(1), after f3g1+f6g8(2), after f3g1+f6g8(3)
    const eightMoves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(getDrawClaimEligibility(eightMoves).threefoldCurrent).toBe(true);
    expect(canClaimDrawWithIntendedMove(loop, { from: 'f6', to: 'g8' })).toBe('threefold_claim');

    // Fivefold automatic draw at 16 halfmoves (4 full repetitions after initial = 5 occurrences)
    const fifteen = [
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
    ];
    const fivefold = validateAndApplyMove(fifteen, { from: 'f6', to: 'g8' });
    expect(fivefold.ok).toBe(true);
    if (fivefold.ok) {
      expect(fivefold.terminalResult).toEqual({ result: '1/2-1/2', termination: 'fivefold' });
    }
  });

  it('adjudicates dead positions and timeout possible-mate exceptions accurately', () => {
    // K+B vs K+B on same-colored squares (c2 and f1 are both light squares) is dead
    const sameColorBishops = new Chess('4k3/8/8/8/8/8/2B5/4Kb2 w - - 0 1');
    expect(isDeadPosition(sameColorBishops)).toBe(true);

    // K+N+N vs K: not dead, and White CAN mate with cooperation on Black timeout
    const twoKnightsFen = '4k3/8/8/8/8/8/3NN3/4K3 b - - 0 1';
    expect(canSidePossiblyMate(new Chess(twoKnightsFen), 'w')).toBe(true);
    expect(resolveTimeoutResult([], 'b', twoKnightsFen)).toEqual({
      result: '1-0',
      termination: 'timeout',
    });

    // K vs K+Q where K+Q times out: lone K cannot mate -> draw
    const loneKingVsQueen = '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1';
    expect(resolveTimeoutResult([], 'w', loneKingVsQueen)).toEqual({
      result: '1/2-1/2',
      termination: 'timeout_insufficient_mating_material',
    });
  });

  it('tracks captured pieces and generates valid PGN', () => {
    const history = ['e2e4', 'd7d5', 'e4d5', 'd8d5'];
    const captured = getCapturedPieces(history);
    expect(captured.byWhite).toEqual(['p']);
    expect(captured.byBlack).toEqual(['p']);
    expect(captured.materialBalance).toBe(0);

    const pgn = buildPgn(history, {
      white: 'Alice',
      black: 'Bob',
      result: '*',
      timeControl: '600+0',
    });
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('1. e4 d5 2. exd5 Qxd5');
  });
});

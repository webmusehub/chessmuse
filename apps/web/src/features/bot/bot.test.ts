import { describe, expect, it } from 'vitest';
import { BOT_CHARACTERS, getBotById } from './bots';
import {
  computeBoundedMoveTimeMs,
  formatGoCommand,
  formatPositionCommand,
  formatSetOptionCommand,
  isValidUciMoveFormat,
  parseUciLine,
} from './uci';

describe('Bot Roster & UCI Protocol Helpers', () => {
  it('defines all 11 ChessMuse bots across 4 categories with free availability', () => {
    expect(BOT_CHARACTERS).toHaveLength(11);
    const categories = new Set(BOT_CHARACTERS.map((b) => b.category));
    expect(categories).toEqual(new Set(['beginner', 'intermediate', 'advanced', 'expert']));
    expect(getBotById('pawn')?.targetDifficulty).toBe(200);
    expect(getBotById('chessmuse-ultimate')?.targetDifficulty).toBe('Max');
  });

  it('parses uciok, readyok, info, and bestmove UCI responses', () => {
    expect(parseUciLine('uciok')).toEqual({ type: 'uciok' });
    expect(parseUciLine('readyok')).toEqual({ type: 'readyok' });
    expect(parseUciLine('bestmove e2e4 ponder e7e5')).toEqual({
      type: 'bestmove',
      move: 'e2e4',
      ponder: 'e7e5',
    });
    expect(parseUciLine('info depth 4 multipv 2 score cp -35 pv d2d4 d7d5')).toEqual({
      type: 'info',
      multipv: 2,
      scoreCp: -35,
      scoreMate: undefined,
      pvMove: 'd2d4',
    });
  });

  it('formats UCI commands and validates move strings', () => {
    expect(formatSetOptionCommand('Skill Level', 6)).toBe('setoption name Skill Level value 6');
    expect(formatPositionCommand([])).toBe('position startpos');
    expect(formatPositionCommand(['e2e4', 'e7e5'])).toBe('position startpos moves e2e4 e7e5');
    expect(formatGoCommand({ depth: 8, moveTimeMs: 900 })).toBe('go depth 8 movetime 900');

    expect(isValidUciMoveFormat('e2e4')).toBe(true);
    expect(isValidUciMoveFormat('a7a8q')).toBe(true);
    expect(isValidUciMoveFormat('e2e9')).toBe(false);
    expect(isValidUciMoveFormat('(none)')).toBe(false);
  });

  it('bounds bot search time against remaining clock', () => {
    expect(computeBoundedMoveTimeMs(null, 1200)).toBe(1200);
    expect(computeBoundedMoveTimeMs(600_000, 1200)).toBe(1200);
    expect(computeBoundedMoveTimeMs(1000, 1200)).toBe(350);
    expect(computeBoundedMoveTimeMs(300, 1200)).toBe(120);
  });
});

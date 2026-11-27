import { STANDARD_START_FEN } from '@chessmuse/chess-domain';

export type ParsedUciLine =
  | { readonly type: 'uciok' }
  | { readonly type: 'readyok' }
  | { readonly type: 'bestmove'; readonly move: string; readonly ponder?: string }
  | {
      readonly type: 'info';
      readonly multipv?: number;
      readonly pvMove?: string;
      readonly scoreCp?: number;
      readonly scoreMate?: number;
    }
  | { readonly type: 'other'; readonly raw: string };

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function isValidUciMoveFormat(move: string): boolean {
  return UCI_MOVE_RE.test(move);
}

/**
 * Parses a single stdout/postMessage line from Stockfish UCI.
 */
export function parseUciLine(rawLine: string): ParsedUciLine {
  const line = rawLine.trim();
  if (line === 'uciok') {
    return { type: 'uciok' };
  }
  if (line === 'readyok') {
    return { type: 'readyok' };
  }
  if (line.startsWith('bestmove ')) {
    const tokens = line.split(/\s+/);
    const move = tokens[1] ?? '';
    const ponderIdx = tokens.indexOf('ponder');
    const ponder = ponderIdx !== -1 ? tokens[ponderIdx + 1] : undefined;
    return { type: 'bestmove', move, ponder };
  }
  if (line.startsWith('info ')) {
    const tokens = line.split(/\s+/);
    let multipv: number | undefined;
    let pvMove: string | undefined;
    let scoreCp: number | undefined;
    let scoreMate: number | undefined;

    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === 'multipv' && tokens[i + 1]) {
        const parsed = Number.parseInt(tokens[i + 1] ?? '', 10);
        if (!Number.isNaN(parsed)) multipv = parsed;
      } else if (tok === 'cp' && tokens[i + 1]) {
        const parsed = Number.parseInt(tokens[i + 1] ?? '', 10);
        if (!Number.isNaN(parsed)) scoreCp = parsed;
      } else if (tok === 'mate' && tokens[i + 1]) {
        const parsed = Number.parseInt(tokens[i + 1] ?? '', 10);
        if (!Number.isNaN(parsed)) scoreMate = parsed;
      } else if (tok === 'pv' && tokens[i + 1]) {
        const candidate = tokens[i + 1] ?? '';
        if (isValidUciMoveFormat(candidate)) {
          pvMove = candidate;
        }
        break;
      }
    }

    return { type: 'info', multipv, pvMove, scoreCp, scoreMate };
  }

  return { type: 'other', raw: line };
}

export function formatSetOptionCommand(name: string, value: string | number): string {
  return `setoption name ${name} value ${value}`;
}

export function formatPositionCommand(
  uciHistory: readonly string[],
  initialFen: string = STANDARD_START_FEN,
): string {
  const base =
    initialFen === STANDARD_START_FEN ? 'position startpos' : `position fen ${initialFen}`;
  if (uciHistory.length === 0) {
    return base;
  }
  return `${base} moves ${uciHistory.join(' ')}`;
}

export function formatGoCommand({
  depth,
  moveTimeMs,
}: {
  readonly depth?: number;
  readonly moveTimeMs?: number;
}): string {
  const parts = ['go'];
  if (depth !== undefined && depth > 0) {
    parts.push('depth', String(depth));
  }
  if (moveTimeMs !== undefined && moveTimeMs > 0) {
    parts.push('movetime', String(Math.round(moveTimeMs)));
  }
  return parts.join(' ');
}

/**
 * Bounds bot search time so it never exceeds a safe fraction of remaining bot clock.
 */
export function computeBoundedMoveTimeMs(
  remainingBotMs: number | null,
  configuredMaxMs: number,
): number {
  if (remainingBotMs === null) {
    return configuredMaxMs;
  }
  if (remainingBotMs <= 500) {
    return Math.max(80, Math.floor(remainingBotMs * 0.4));
  }
  return Math.max(100, Math.min(configuredMaxMs, Math.floor(remainingBotMs * 0.35)));
}

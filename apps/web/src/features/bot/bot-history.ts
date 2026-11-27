import type { GameResultCode, TerminationReason } from '@chessmuse/chess-domain';
import type { BotCategory } from './bots';

export interface BotMatchRecord {
  readonly gameId: string;
  readonly botId: string;
  readonly botName: string;
  readonly botCategory: BotCategory;
  readonly botDifficulty: string;
  readonly playerColor: 'w' | 'b';
  readonly timeControlLabel: string;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly startingFen: string;
  readonly uciHistory: readonly string[];
  readonly pgn: string;
  readonly result: Exclude<GameResultCode, '*'>;
  readonly termination: TerminationReason;
  readonly startedAt: string;
  readonly completedAt: string;
}

const BOT_HISTORY_STORAGE_KEY = 'chessmuse:bot-history:v1';
const MAX_STORED_BOT_GAMES = 30;

function isValidBotMatchRecord(item: unknown): item is BotMatchRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.gameId === 'string' &&
    typeof r.botId === 'string' &&
    typeof r.botName === 'string' &&
    typeof r.botDifficulty === 'string' &&
    (r.playerColor === 'w' || r.playerColor === 'b') &&
    typeof r.timeControlLabel === 'string' &&
    typeof r.startingFen === 'string' &&
    Array.isArray(r.uciHistory) &&
    r.uciHistory.every((m) => typeof m === 'string') &&
    typeof r.pgn === 'string' &&
    (r.result === '1-0' || r.result === '0-1' || r.result === '1/2-1/2') &&
    typeof r.termination === 'string' &&
    typeof r.startedAt === 'string' &&
    typeof r.completedAt === 'string'
  );
}

export function loadBotMatchHistory(): {
  readonly records: readonly BotMatchRecord[];
  readonly corrupted: boolean;
} {
  if (typeof window === 'undefined') return { records: [], corrupted: false };
  try {
    const raw = window.localStorage.getItem(BOT_HISTORY_STORAGE_KEY);
    if (!raw) return { records: [], corrupted: false };
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return { records: [], corrupted: true };
    }
    const valid = parsed.filter(isValidBotMatchRecord);
    return {
      records: valid,
      corrupted: valid.length !== parsed.length,
    };
  } catch {
    return { records: [], corrupted: true };
  }
}

export function saveBotMatchRecord(record: BotMatchRecord): {
  readonly ok: boolean;
  readonly error?: 'STORAGE_QUOTA_EXCEEDED' | 'STORAGE_UNAVAILABLE';
} {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'STORAGE_UNAVAILABLE' };
  }

  const { records } = loadBotMatchHistory();
  const deduped = [record, ...records.filter((r) => r.gameId !== record.gameId)].slice(
    0,
    MAX_STORED_BOT_GAMES,
  );

  try {
    window.localStorage.setItem(BOT_HISTORY_STORAGE_KEY, JSON.stringify(deduped));
    return { ok: true };
  } catch {
    // Attempt eviction down to 5 most recent records on quota pressure.
    try {
      window.localStorage.setItem(BOT_HISTORY_STORAGE_KEY, JSON.stringify(deduped.slice(0, 5)));
      return { ok: true };
    } catch {
      return { ok: false, error: 'STORAGE_QUOTA_EXCEEDED' };
    }
  }
}

export function clearBotMatchHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BOT_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore errors on cleanup.
  }
}

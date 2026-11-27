import type { PieceSymbol } from 'chess.js';
import { Clock } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

const PIECE_UNICODE: Record<PieceSymbol, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
  k: '♚',
};

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${String(seconds).padStart(2, '0')}.${tenths}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function PlayerStrip({
  name,
  color,
  isActive,
  remainingMs,
  isUntimed,
  capturedPieces,
  materialAdvantage,
}: {
  readonly name: string;
  readonly color: 'w' | 'b';
  readonly isActive: boolean;
  readonly remainingMs: number;
  readonly isUntimed: boolean;
  readonly capturedPieces: readonly PieceSymbol[];
  readonly materialAdvantage: number;
}) {
  const isLowTime = !isUntimed && remainingMs > 0 && remainingMs <= 15_000;
  const isExpired = !isUntimed && remainingMs <= 0;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 ${
        isActive
          ? 'border-[var(--primary)] bg-[var(--surface-raised)]'
          : 'border-[var(--border)] bg-[var(--surface)]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} size="sm" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--text)]">{name}</span>
            <Badge tone={isActive ? 'primary' : 'neutral'}>
              {color === 'w' ? 'White' : 'Black'}
              {isActive ? ' · Turn' : ''}
            </Badge>
          </div>
          <div className="mt-0.5 flex min-h-[18px] flex-wrap items-center gap-1 text-xs text-[var(--text-muted)]">
            {capturedPieces.map((piece, idx) => (
              <span key={`${piece}-${idx}`} aria-label={`Captured ${piece}`}>
                {PIECE_UNICODE[piece]}
              </span>
            ))}
            {materialAdvantage > 0 ? (
              <span className="ml-1 font-semibold text-[var(--primary)]">+{materialAdvantage}</span>
            ) : null}
          </div>
        </div>
      </div>

      <div
        aria-label={`${name} clock`}
        className={`tabular-nums flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-lg font-bold sm:text-xl ${
          isExpired
            ? 'border-[var(--danger)] bg-[var(--danger)]/15 text-[var(--danger)]'
            : isLowTime
              ? 'border-[var(--warning)] bg-[var(--warning)]/15 text-[var(--warning)]'
              : isActive
                ? 'border-[var(--primary)] bg-[var(--background)] text-[var(--text)]'
                : 'border-[var(--border)] bg-[var(--background)] text-[var(--text-muted)]'
        }`}
      >
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{isUntimed ? 'Untimed' : formatClockMs(remainingMs)}</span>
      </div>
    </div>
  );
}

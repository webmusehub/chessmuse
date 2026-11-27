'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RotateCcw, ArrowRight } from 'lucide-react';
import type { PromotionPiece, Square } from '@chessmuse/contracts';
import { validateAndApplyMove } from '@chessmuse/chess-domain';
import { ChessBoardView } from '@/components/chess/chess-board';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function HeroBoardPreview() {
  const [uciHistory, setUciHistory] = useState<string[]>(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>({
    from: 'b8',
    to: 'c6',
  });
  const [statusText, setStatusText] = useState('White to move · Interactive preview');

  const handleMove = (move: { from: Square; to: Square; promotion?: PromotionPiece }): boolean => {
    const res = validateAndApplyMove(uciHistory, move);
    if (!res.ok) return false;
    setUciHistory((prev) => [...prev, res.move.uci]);
    setLastMove({ from: move.from, to: move.to });
    if (res.terminalResult) {
      setStatusText(`Game over (${res.terminalResult.result})`);
    } else {
      setStatusText(`${res.turnAfter === 'w' ? 'White' : 'Black'} to move · ${res.move.san}`);
    }
    return true;
  };

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="primary">{statusText}</Badge>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => {
            setUciHistory([]);
            setLastMove(null);
            setStatusText('White to move · Starting position');
          }}
        >
          Reset
        </Button>
      </div>
      <ChessBoardView
        boardId="landing-preview-board"
        uciHistory={uciHistory}
        lastMove={lastMove}
        onAttemptMove={handleMove}
        statusAnnouncement={statusText}
      />
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>Drag, click, or use keyboard arrows</span>
        <Link
          href="/play/local"
          className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
        >
          <span>Full local 1v1</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

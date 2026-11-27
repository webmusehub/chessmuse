'use client';

import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowLeftRight,
  Copy,
  Download,
} from 'lucide-react';
import type { Square } from '@chessmuse/contracts';
import type { BotMatchRecord } from '@/features/bot/bot-history';
import { ChessBoardView } from '@/components/chess/chess-board';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';

export function BotReplayDialog({
  record,
  onClose,
}: {
  readonly record: BotMatchRecord | null;
  readonly onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [plyIndex, setPlyIndex] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');

  const activeRecord = record;
  const maxPly = activeRecord?.uciHistory.length ?? 0;
  const clampedPly = Math.min(plyIndex, maxPly);

  const slicedHistory = useMemo(
    () => (activeRecord ? activeRecord.uciHistory.slice(0, clampedPly) : []),
    [activeRecord, clampedPly],
  );

  const lastMove = useMemo(() => {
    const uci = slicedHistory[slicedHistory.length - 1];
    if (!uci) return null;
    return {
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
    };
  }, [slicedHistory]);

  if (!activeRecord) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeRecord.pgn);
      pushToast('PGN copied to clipboard.', 'success');
    } catch {
      pushToast('Failed to copy PGN.', 'error');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeRecord.pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessmuse-bot-${activeRecord.botId}-${activeRecord.gameId.slice(0, 8)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog
      open={Boolean(activeRecord)}
      onClose={onClose}
      title={`Replay vs ${activeRecord.botName} (AI)`}
      description={`Result: ${activeRecord.result} · ${activeRecord.termination} · ${activeRecord.timeControlLabel}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span>
            You played {activeRecord.playerColor === 'w' ? 'White' : 'Black'} · Move {clampedPly} /{' '}
            {maxPly}
          </span>
          <Badge tone="neutral">Unrated AI Match</Badge>
        </div>

        <ChessBoardView
          boardId="bot-replay-board"
          uciHistory={slicedHistory}
          initialFen={activeRecord.startingFen}
          orientation={orientation}
          disabled
          lastMove={lastMove}
          onAttemptMove={() => false}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              aria-label="First move"
              disabled={clampedPly === 0}
              onClick={() => setPlyIndex(0)}
            >
              <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label="Previous move"
              disabled={clampedPly === 0}
              onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label="Next move"
              disabled={clampedPly >= maxPly}
              onClick={() => setPlyIndex((p) => Math.min(maxPly, p + 1))}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label="Last move"
              disabled={clampedPly >= maxPly}
              onClick={() => setPlyIndex(maxPly)}
            >
              <ChevronsRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void handleCopy()}>
              <Copy className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button size="sm" variant="ghost" onClick={handleDownload}>
              <Download className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

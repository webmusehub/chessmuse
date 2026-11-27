'use client';

import { useCallback, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import type { PromotionPiece, Square } from '@chessmuse/contracts';
import {
  getCheckedKingSquare,
  getLegalDestinations,
  replayUciHistory,
  requiresPromotionChoice,
  STANDARD_START_FEN,
} from '@chessmuse/chess-domain';
import { BOARD_THEMES, usePreferences } from '@/lib/preferences';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export interface ChessBoardViewProps {
  readonly uciHistory: readonly string[];
  readonly initialFen?: string;
  readonly orientation?: 'white' | 'black';
  readonly disabled?: boolean;
  readonly lastMove?: { readonly from: Square; readonly to: Square } | null;
  readonly onAttemptMove: (move: {
    readonly from: Square;
    readonly to: Square;
    readonly promotion?: PromotionPiece;
  }) => boolean;
  readonly boardId?: string;
  readonly statusAnnouncement?: string;
}

const PROMOTION_CHOICES: readonly {
  readonly piece: PromotionPiece;
  readonly label: string;
  readonly symbol: string;
}[] = [
  { piece: 'q', label: 'Queen', symbol: '♕' },
  { piece: 'r', label: 'Rook', symbol: '♖' },
  { piece: 'b', label: 'Bishop', symbol: '♗' },
  { piece: 'n', label: 'Knight', symbol: '♘' },
];

function stepSquare(square: Square, dx: number, dy: number): Square {
  const fileIndex = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rankNumber = Number.parseInt(square[1] ?? '1', 10);
  const nextFile = Math.max(0, Math.min(7, fileIndex + dx));
  const nextRank = Math.max(1, Math.min(8, rankNumber + dy));
  return `${String.fromCharCode('a'.charCodeAt(0) + nextFile)}${nextRank}` as Square;
}

export function ChessBoardView({
  uciHistory,
  initialFen = STANDARD_START_FEN,
  orientation = 'white',
  disabled = false,
  lastMove = null,
  onAttemptMove,
  boardId = 'chessmuse-board',
  statusAnnouncement = '',
}: ChessBoardViewProps) {
  const { preferences } = usePreferences();
  const palette = BOARD_THEMES[preferences.boardTheme];

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [focusedSquare, setFocusedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    readonly from: Square;
    readonly to: Square;
  } | null>(null);

  const chess = useMemo(() => replayUciHistory(uciHistory, initialFen), [uciHistory, initialFen]);
  const currentFen = useMemo(() => chess.fen(), [chess]);
  const checkedKingSquare = useMemo(
    () => getCheckedKingSquare(uciHistory, initialFen),
    [uciHistory, initialFen],
  );

  const legalTargets = useMemo(() => {
    if (!selectedSquare || disabled) return new Set<Square>();
    return new Set(getLegalDestinations(uciHistory, selectedSquare, initialFen));
  }, [selectedSquare, disabled, uciHistory, initialFen]);

  const tryCommitMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (disabled) return false;
      if (requiresPromotionChoice(uciHistory, from, to, initialFen)) {
        setPendingPromotion({ from, to });
        return false;
      }
      const accepted = onAttemptMove({ from, to });
      if (accepted) {
        setSelectedSquare(null);
      }
      return accepted;
    },
    [disabled, initialFen, onAttemptMove, uciHistory],
  );

  const handleSquareSelect = useCallback(
    (squareStr: string) => {
      if (disabled) return;
      const square = squareStr as Square;

      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      if (selectedSquare && legalTargets.has(square)) {
        tryCommitMove(selectedSquare, square);
        return;
      }

      const boardPiece = new Chess(currentFen).get(square as Parameters<Chess['get']>[0]);
      if (boardPiece && boardPiece.color === chess.turn()) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [chess, currentFen, disabled, legalTargets, selectedSquare, tryCommitMove],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
      const dir = orientation === 'white' ? 1 : -1;
      const current = focusedSquare ?? selectedSquare ?? ('e2' as Square);

      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          setFocusedSquare(stepSquare(current, 0, dir));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setFocusedSquare(stepSquare(current, 0, -dir));
          break;
        case 'ArrowRight':
          e.preventDefault();
          setFocusedSquare(stepSquare(current, dir, 0));
          break;
        case 'ArrowLeft':
          e.preventDefault();
          setFocusedSquare(stepSquare(current, -dir, 0));
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          handleSquareSelect(current);
          break;
        case 'Escape':
          e.preventDefault();
          setSelectedSquare(null);
          setFocusedSquare(null);
          break;
      }
    },
    [disabled, focusedSquare, handleSquareSelect, orientation, selectedSquare],
  );

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};

    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: 'rgba(245, 158, 11, 0.34)' };
      styles[lastMove.to] = { backgroundColor: 'rgba(245, 158, 11, 0.34)' };
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        ...styles[selectedSquare],
        backgroundColor: 'rgba(167, 139, 250, 0.48)',
        boxShadow: 'inset 0 0 0 3px #6D28D9',
      };
    }

    if (preferences.showLegalMoves && legalTargets.size > 0) {
      const boardState = new Chess(currentFen);
      for (const target of legalTargets) {
        const occupied = Boolean(boardState.get(target as Parameters<Chess['get']>[0]));
        styles[target] = {
          ...styles[target],
          background: occupied
            ? 'radial-gradient(circle, transparent 58%, rgba(109, 40, 217, 0.65) 62%, rgba(109, 40, 217, 0.65) 74%, transparent 78%)'
            : 'radial-gradient(circle, rgba(109, 40, 217, 0.65) 22%, transparent 25%)',
        };
      }
    }

    if (checkedKingSquare) {
      styles[checkedKingSquare] = {
        ...styles[checkedKingSquare],
        background:
          'radial-gradient(circle, rgba(239, 68, 68, 0.85) 0%, rgba(220, 38, 38, 0.45) 65%, transparent 78%)',
        boxShadow: 'inset 0 0 0 3px #EF4444',
      };
    }

    if (focusedSquare) {
      styles[focusedSquare] = {
        ...styles[focusedSquare],
        outline: '3px solid #C4B5FD',
        outlineOffset: '-3px',
      };
    }

    return styles;
  }, [
    checkedKingSquare,
    currentFen,
    focusedSquare,
    lastMove,
    legalTargets,
    preferences.showLegalMoves,
    selectedSquare,
  ]);

  return (
    <div
      tabIndex={0}
      role="application"
      aria-label="Interactive chessboard. Use arrow keys to navigate squares, Enter or Space to select and move, Escape to cancel."
      onKeyDown={handleKeyDown}
      className="relative aspect-square w-full max-w-[720px] select-none overflow-hidden rounded-[4px] border border-[var(--border)] shadow-lg"
    >
      <Chessboard
        options={{
          id: boardId,
          position: currentFen,
          boardOrientation: orientation,
          showNotation: preferences.showCoordinates,
          showAnimations: preferences.animationsEnabled,
          animationDurationInMs: preferences.animationsEnabled ? 150 : 0,
          allowDragging: !disabled,
          darkSquareStyle: { backgroundColor: palette.dark },
          lightSquareStyle: { backgroundColor: palette.light },
          squareStyles,
          onSquareClick: ({ square }) => handleSquareSelect(square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (!targetSquare || sourceSquare === targetSquare) return false;
            return tryCommitMove(sourceSquare as Square, targetSquare as Square);
          },
        }}
      />

      <div aria-live="polite" className="sr-only">
        {statusAnnouncement}
        {focusedSquare ? ` Focused square ${focusedSquare}.` : ''}
      </div>

      <Dialog
        open={pendingPromotion !== null}
        onClose={() => setPendingPromotion(null)}
        title="Choose promotion piece"
        description="Select a piece to promote your pawn."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PROMOTION_CHOICES.map((choice) => (
            <Button
              key={choice.piece}
              variant="secondary"
              className="flex-col py-3"
              onClick={() => {
                if (!pendingPromotion) return;
                const { from, to } = pendingPromotion;
                setPendingPromotion(null);
                const accepted = onAttemptMove({ from, to, promotion: choice.piece });
                if (accepted) {
                  setSelectedSquare(null);
                }
              }}
            >
              <span className="text-2xl" aria-hidden="true">
                {choice.symbol}
              </span>
              <span className="text-xs">{choice.label}</span>
            </Button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}

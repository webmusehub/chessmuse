'use client';

import { useEffect, useRef, useState } from 'react';
import type { RecordedMove } from '@chessmuse/chess-domain';
import { ChevronDown, ChevronUp } from 'lucide-react';

export function MoveHistoryPanel({
  moves,
  collapsibleOnMobile = false,
}: {
  readonly moves: readonly RecordedMove[];
  readonly collapsibleOnMobile?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [expandedMobile, setExpandedMobile] = useState(false);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [moves.length]);

  const pairs: Array<{
    readonly moveNumber: number;
    readonly white?: RecordedMove;
    readonly black?: RecordedMove;
  }> = [];

  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      moveNumber: i / 2 + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--text)]">
          Move History ({moves.length} ply)
        </h3>
        {collapsibleOnMobile ? (
          <button
            type="button"
            onClick={() => setExpandedMobile((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] lg:hidden"
          >
            <span>{expandedMobile ? 'Hide' : 'Show'}</span>
            {expandedMobile ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      <div
        ref={listRef}
        className={`mt-3 max-h-60 overflow-y-auto pr-1 ${
          collapsibleOnMobile && !expandedMobile ? 'hidden lg:block' : 'block'
        }`}
      >
        {pairs.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No moves played yet. White to move.</p>
        ) : (
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="sr-only">
              <tr>
                <th>Move</th>
                <th>White</th>
                <th>Black</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((pair) => (
                <tr
                  key={pair.moveNumber}
                  className="border-b border-[var(--border)]/40 last:border-0"
                >
                  <td className="w-10 py-1 text-xs text-[var(--text-muted)]">{pair.moveNumber}.</td>
                  <td className="py-1 font-medium text-[var(--text)]">{pair.white?.san ?? ''}</td>
                  <td className="py-1 font-medium text-[var(--text)]">{pair.black?.san ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

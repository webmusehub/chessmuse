import type { MatchHistoryItem } from '@chessmuse/contracts';

export function getMatchOutcomeLabel(item: MatchHistoryItem): {
  readonly label: 'WIN' | 'LOSS' | 'DRAW' | 'ENDED';
  readonly tone: 'success' | 'danger' | 'neutral';
  readonly opponentHandle: string;
} {
  const opponentHandle =
    item.playerColor === 'w'
      ? item.blackHandle
      : item.playerColor === 'b'
        ? item.whiteHandle
        : `${item.whiteHandle} vs ${item.blackHandle}`;

  if (item.result === '1/2-1/2') {
    return { label: 'DRAW', tone: 'neutral', opponentHandle };
  }
  if (item.playerColor === 'w') {
    return item.result === '1-0'
      ? { label: 'WIN', tone: 'success', opponentHandle }
      : { label: 'LOSS', tone: 'danger', opponentHandle };
  }
  if (item.playerColor === 'b') {
    return item.result === '0-1'
      ? { label: 'WIN', tone: 'success', opponentHandle }
      : { label: 'LOSS', tone: 'danger', opponentHandle };
  }
  return { label: 'ENDED', tone: 'neutral', opponentHandle };
}

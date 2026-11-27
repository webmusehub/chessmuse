'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Download,
  Flag,
  Handshake,
  RotateCcw,
  Undo2,
  Play,
} from 'lucide-react';
import { TIME_CONTROL_PRESETS, type PromotionPiece, type Square } from '@chessmuse/contracts';
import {
  buildPgn,
  getCapturedPieces,
  getDrawClaimEligibility,
  replayUciHistory,
  resolveTimeoutResult,
  validateAndApplyMove,
  type GameResultCode,
  type RecordedMove,
  type TerminationReason,
} from '@chessmuse/chess-domain';
import { AppShell } from '@/components/layout/app-shell';
import { ChessBoardView } from '@/components/chess/chess-board';
import { PlayerStrip } from '@/components/chess/player-strip';
import { MoveHistoryPanel } from '@/components/chess/move-history';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { usePreferences } from '@/lib/preferences';
import { playChessSound } from '@/lib/sound';

type LocalTimeControlId = 'bullet_1_0' | 'blitz_3_2' | 'rapid_10_0' | 'untimed';
type ColorAssignment = 'p1_white' | 'p1_black' | 'random';

interface LocalMatchState {
  readonly phase: 'setup' | 'playing' | 'finished';
  readonly whiteName: string;
  readonly blackName: string;
  readonly timeControlId: LocalTimeControlId;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly uciHistory: readonly string[];
  readonly recordedMoves: readonly RecordedMove[];
  readonly moveClocksSnapshot: readonly { readonly whiteMs: number; readonly blackMs: number }[];
  readonly pendingDrawBy: 'w' | 'b' | null;
  readonly result: GameResultCode;
  readonly termination: TerminationReason | null;
}

const LOCAL_STORAGE_KEY = 'chessmuse:local-game:v1';

const INITIAL_MATCH: LocalMatchState = {
  phase: 'setup',
  whiteName: 'Player 1',
  blackName: 'Player 2',
  timeControlId: 'rapid_10_0',
  baseMs: 600_000,
  incrementMs: 0,
  whiteMs: 600_000,
  blackMs: 600_000,
  uciHistory: [],
  recordedMoves: [],
  moveClocksSnapshot: [],
  pendingDrawBy: null,
  result: '*',
  termination: null,
};

function getTimeControlConfig(id: LocalTimeControlId): {
  label: string;
  baseMs: number;
  incrementMs: number;
} {
  if (id === 'untimed') {
    return { label: 'Untimed', baseMs: 0, incrementMs: 0 };
  }
  const preset = TIME_CONTROL_PRESETS[id];
  return {
    label: preset.label,
    baseMs: preset.baseMs,
    incrementMs: preset.incrementMs,
  };
}

function formatTerminationLabel(reason: TerminationReason | null): string {
  switch (reason) {
    case 'checkmate':
      return 'Checkmate';
    case 'resign':
      return 'Resignation';
    case 'timeout':
      return 'Time expired';
    case 'timeout_insufficient_mating_material':
      return 'Draw — timeout with insufficient mating material';
    case 'stalemate':
      return 'Stalemate';
    case 'dead_position':
      return 'Dead position (insufficient material)';
    case 'draw_agreement':
      return 'Draw by agreement';
    case 'threefold_claim':
      return 'Draw by threefold repetition';
    case 'fifty_move_claim':
      return 'Draw by 50-move rule';
    case 'fivefold':
      return 'Automatic draw by fivefold repetition';
    case 'seventyfive_move':
      return 'Automatic draw by 75-move rule';
    default:
      return 'Match finished';
  }
}

export default function LocalPlayPage() {
  const { preferences } = usePreferences();
  const { pushToast } = useToast();

  const [match, setMatch] = useState<LocalMatchState>(() => {
    if (typeof window === 'undefined') return INITIAL_MATCH;
    try {
      const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!saved) return INITIAL_MATCH;
      const parsed = JSON.parse(saved) as Partial<LocalMatchState>;
      if (parsed.phase === 'playing' || parsed.phase === 'finished') {
        return {
          ...INITIAL_MATCH,
          ...parsed,
          uciHistory: Array.isArray(parsed.uciHistory) ? parsed.uciHistory : [],
          recordedMoves: Array.isArray(parsed.recordedMoves) ? parsed.recordedMoves : [],
          moveClocksSnapshot: Array.isArray(parsed.moveClocksSnapshot)
            ? parsed.moveClocksSnapshot
            : [],
        };
      }
    } catch {
      // Ignore malformed local storage state.
    }
    return INITIAL_MATCH;
  });

  // Setup form state
  const [p1Name, setP1Name] = useState('Player 1');
  const [p2Name, setP2Name] = useState('Player 2');
  const [assignment, setAssignment] = useState<ColorAssignment>('p1_white');
  const [selectedControl, setSelectedControl] = useState<LocalTimeControlId>('rapid_10_0');

  // UI state
  const [orientation, setOrientation] = useState<'white' | 'black'>(preferences.defaultOrientation);
  const [confirmAction, setConfirmAction] = useState<'resign' | 'restart' | null>(null);
  const [resultDismissed, setResultDismissed] = useState(false);

  const lastTickRef = useRef<number | null>(null);

  const chessState = useMemo(() => replayUciHistory(match.uciHistory), [match.uciHistory]);
  const activeTurn = chessState.turn();
  const isUntimed = match.timeControlId === 'untimed';

  // Persist local match to localStorage for refresh recovery
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (match.phase === 'setup') {
        window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      } else {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(match));
      }
    } catch {
      // Continue in memory if storage fails.
    }
  }, [match]);

  // Monotonic local clock ticker
  useEffect(() => {
    if (match.phase !== 'playing' || isUntimed) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const timerId = window.setInterval(() => {
      const now = performance.now();
      const prev = lastTickRef.current ?? now;
      const elapsed = Math.max(0, Math.round(now - prev));
      lastTickRef.current = now;

      setMatch((curr) => {
        if (curr.phase !== 'playing' || curr.timeControlId === 'untimed') return curr;
        const turn = replayUciHistory(curr.uciHistory).turn();
        const nextWhite = turn === 'w' ? Math.max(0, curr.whiteMs - elapsed) : curr.whiteMs;
        const nextBlack = turn === 'b' ? Math.max(0, curr.blackMs - elapsed) : curr.blackMs;

        if ((turn === 'w' && nextWhite === 0) || (turn === 'b' && nextBlack === 0)) {
          const timeoutOutcome = resolveTimeoutResult(curr.uciHistory, turn);
          playChessSound('gameOver', preferences.soundEnabled);
          return {
            ...curr,
            whiteMs: nextWhite,
            blackMs: nextBlack,
            phase: 'finished',
            result: timeoutOutcome.result,
            termination: timeoutOutcome.termination,
            pendingDrawBy: null,
          };
        }

        return {
          ...curr,
          whiteMs: nextWhite,
          blackMs: nextBlack,
        };
      });
    }, 100);

    return () => window.clearInterval(timerId);
  }, [match.phase, isUntimed, preferences.soundEnabled]);

  const startNewGame = useCallback(
    (whitePlayer: string, blackPlayer: string, controlId: LocalTimeControlId) => {
      const tc = getTimeControlConfig(controlId);
      setMatch({
        phase: 'playing',
        whiteName: whitePlayer.trim() || 'White',
        blackName: blackPlayer.trim() || 'Black',
        timeControlId: controlId,
        baseMs: tc.baseMs,
        incrementMs: tc.incrementMs,
        whiteMs: tc.baseMs,
        blackMs: tc.baseMs,
        uciHistory: [],
        recordedMoves: [],
        moveClocksSnapshot: [],
        pendingDrawBy: null,
        result: '*',
        termination: null,
      });
      setResultDismissed(false);
    },
    [],
  );

  const handleStartFromSetup = () => {
    let white = p1Name.trim() || 'Player 1';
    let black = p2Name.trim() || 'Player 2';
    if (assignment === 'p1_black' || (assignment === 'random' && Math.random() < 0.5)) {
      [white, black] = [black, white];
    }
    startNewGame(white, black, selectedControl);
  };

  const handleAttemptMove = useCallback(
    (move: { from: Square; to: Square; promotion?: PromotionPiece }): boolean => {
      if (match.phase !== 'playing') return false;
      const res = validateAndApplyMove(match.uciHistory, move);
      if (!res.ok) return false;

      const moverColor = res.move.color;
      const nextWhiteMs =
        moverColor === 'w' && !isUntimed ? match.whiteMs + match.incrementMs : match.whiteMs;
      const nextBlackMs =
        moverColor === 'b' && !isUntimed ? match.blackMs + match.incrementMs : match.blackMs;

      if (res.terminalResult) {
        playChessSound('gameOver', preferences.soundEnabled);
      } else if (res.isCheck) {
        playChessSound('check', preferences.soundEnabled);
      } else if (res.move.captured) {
        playChessSound('capture', preferences.soundEnabled);
      } else {
        playChessSound('move', preferences.soundEnabled);
      }

      setMatch((curr) => ({
        ...curr,
        uciHistory: [...curr.uciHistory, res.move.uci],
        recordedMoves: [...curr.recordedMoves, res.move],
        moveClocksSnapshot: [
          ...curr.moveClocksSnapshot,
          { whiteMs: curr.whiteMs, blackMs: curr.blackMs },
        ],
        whiteMs: nextWhiteMs,
        blackMs: nextBlackMs,
        pendingDrawBy: null,
        phase: res.terminalResult ? 'finished' : 'playing',
        result: res.terminalResult ? res.terminalResult.result : '*',
        termination: res.terminalResult ? res.terminalResult.termination : null,
      }));
      return true;
    },
    [
      isUntimed,
      match.incrementMs,
      match.phase,
      match.uciHistory,
      match.whiteMs,
      match.blackMs,
      preferences.soundEnabled,
    ],
  );

  const handleUndo = () => {
    if (match.phase !== 'playing' || match.uciHistory.length === 0) return;
    const prevClock = match.moveClocksSnapshot[match.moveClocksSnapshot.length - 1];
    setMatch((curr) => ({
      ...curr,
      uciHistory: curr.uciHistory.slice(0, -1),
      recordedMoves: curr.recordedMoves.slice(0, -1),
      moveClocksSnapshot: curr.moveClocksSnapshot.slice(0, -1),
      whiteMs: prevClock ? prevClock.whiteMs : curr.whiteMs,
      blackMs: prevClock ? prevClock.blackMs : curr.blackMs,
      pendingDrawBy: null,
    }));
  };

  const drawEligibility = useMemo(
    () => getDrawClaimEligibility(match.uciHistory),
    [match.uciHistory],
  );

  const captured = useMemo(() => getCapturedPieces(match.uciHistory), [match.uciHistory]);

  const lastMoveCoords = useMemo(() => {
    const last = match.uciHistory[match.uciHistory.length - 1];
    if (!last) return null;
    return {
      from: last.slice(0, 2) as Square,
      to: last.slice(2, 4) as Square,
    };
  }, [match.uciHistory]);

  const pgnText = useMemo(
    () =>
      buildPgn(match.uciHistory, {
        white: match.whiteName,
        black: match.blackName,
        result: match.result,
        timeControl: isUntimed ? '-' : `${match.baseMs / 1000}+${match.incrementMs / 1000}`,
      }),
    [
      isUntimed,
      match.baseMs,
      match.blackName,
      match.incrementMs,
      match.result,
      match.uciHistory,
      match.whiteName,
    ],
  );

  const handleCopyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgnText);
      pushToast('PGN copied to clipboard.', 'success');
    } catch {
      pushToast('Could not copy PGN.', 'error');
    }
  };

  const handleDownloadPgn = () => {
    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessmuse-local-${Date.now()}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const topColor = orientation === 'white' ? 'b' : 'w';
  const bottomColor = orientation === 'white' ? 'w' : 'b';

  const statusAnnouncement =
    match.phase === 'finished'
      ? `Game over: ${match.result}. ${formatTerminationLabel(match.termination)}.`
      : `${activeTurn === 'w' ? 'White' : 'Black'} to move.${chessState.inCheck() ? ' Check!' : ''}`;

  return (
    <AppShell suppressBottomNav={match.phase === 'playing'}>
      {match.phase === 'setup' ? (
        <div className="mx-auto max-w-xl py-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Local 1v1 Match Setup</CardTitle>
                <Badge tone="success">Offline · Unrated</Badge>
              </div>
              <CardDescription>
                Play on one device without an account or network connection. Local matches never
                affect competitive ratings.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Player 1 Name"
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  maxLength={24}
                />
                <Input
                  label="Player 2 Name"
                  value={p2Name}
                  onChange={(e) => setP2Name(e.target.value)}
                  maxLength={24}
                />
              </div>

              <Select
                label="Side Assignment"
                value={assignment}
                onChange={(e) => setAssignment(e.target.value as ColorAssignment)}
                options={[
                  { value: 'p1_white', label: 'Player 1 plays White' },
                  { value: 'p1_black', label: 'Player 1 plays Black' },
                  { value: 'random', label: 'Randomize colors' },
                ]}
              />

              <Select
                label="Time Control"
                value={selectedControl}
                onChange={(e) => setSelectedControl(e.target.value as LocalTimeControlId)}
                options={[
                  { value: 'bullet_1_0', label: 'Bullet · 1 + 0 (1 min)' },
                  { value: 'blitz_3_2', label: 'Blitz · 3 + 2 (3 min + 2 sec)' },
                  { value: 'rapid_10_0', label: 'Rapid · 10 + 0 (10 min)' },
                  { value: 'untimed', label: 'Untimed (No clock)' },
                ]}
              />

              <Button
                size="lg"
                leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
                onClick={handleStartFromSetup}
              >
                Start Local Match
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-4 xl:grid xl:grid-cols-12 xl:items-start xl:gap-6">
          {/* Board Column */}
          <div className="flex flex-col items-center gap-3 xl:col-span-8">
            <div className="w-full max-w-[720px]">
              <PlayerStrip
                name={topColor === 'w' ? match.whiteName : match.blackName}
                color={topColor}
                isActive={match.phase === 'playing' && activeTurn === topColor}
                remainingMs={topColor === 'w' ? match.whiteMs : match.blackMs}
                isUntimed={isUntimed}
                capturedPieces={topColor === 'w' ? captured.byWhite : captured.byBlack}
                materialAdvantage={
                  topColor === 'w'
                    ? Math.max(0, captured.materialBalance)
                    : Math.max(0, -captured.materialBalance)
                }
              />
            </div>

            <ChessBoardView
              boardId="local-1v1-board"
              uciHistory={match.uciHistory}
              orientation={orientation}
              disabled={match.phase !== 'playing'}
              lastMove={lastMoveCoords}
              onAttemptMove={handleAttemptMove}
              statusAnnouncement={statusAnnouncement}
            />

            <div className="w-full max-w-[720px]">
              <PlayerStrip
                name={bottomColor === 'w' ? match.whiteName : match.blackName}
                color={bottomColor}
                isActive={match.phase === 'playing' && activeTurn === bottomColor}
                remainingMs={bottomColor === 'w' ? match.whiteMs : match.blackMs}
                isUntimed={isUntimed}
                capturedPieces={bottomColor === 'w' ? captured.byWhite : captured.byBlack}
                materialAdvantage={
                  bottomColor === 'w'
                    ? Math.max(0, captured.materialBalance)
                    : Math.max(0, -captured.materialBalance)
                }
              />
            </div>
          </div>

          {/* Right / Bottom Panel: Status, Actions, History */}
          <div className="flex flex-col gap-4 xl:col-span-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {match.phase === 'finished'
                      ? `Result: ${match.result}`
                      : `${activeTurn === 'w' ? 'White' : 'Black'} to move`}
                  </CardTitle>
                  <Badge tone={match.phase === 'finished' ? 'info' : 'neutral'}>
                    Local · Unrated
                  </Badge>
                </div>
                <CardDescription>
                  {match.phase === 'finished'
                    ? formatTerminationLabel(match.termination)
                    : chessState.inCheck()
                      ? 'Check! Protect your king.'
                      : `Control: ${getTimeControlConfig(match.timeControlId).label}`}
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-col gap-3">
                {match.pendingDrawBy && match.phase === 'playing' ? (
                  <div className="rounded-[var(--radius-md)] border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs">
                    <p className="font-semibold text-[var(--text)]">
                      {match.pendingDrawBy === 'w' ? match.whiteName : match.blackName} offered a
                      draw.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          playChessSound('gameOver', preferences.soundEnabled);
                          setMatch((curr) => ({
                            ...curr,
                            phase: 'finished',
                            result: '1/2-1/2',
                            termination: 'draw_agreement',
                            pendingDrawBy: null,
                          }));
                        }}
                      >
                        Accept Draw
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setMatch((curr) => ({ ...curr, pendingDrawBy: null }))}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ) : null}

                {drawEligibility.canClaim && match.phase === 'playing' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const reason = drawEligibility.threefoldCurrent
                        ? 'threefold_claim'
                        : 'fifty_move_claim';
                      playChessSound('gameOver', preferences.soundEnabled);
                      setMatch((curr) => ({
                        ...curr,
                        phase: 'finished',
                        result: '1/2-1/2',
                        termination: reason,
                        pendingDrawBy: null,
                      }));
                    }}
                  >
                    Claim Draw (
                    {drawEligibility.threefoldCurrent ? 'Threefold Repetition' : '50-Move Rule'})
                  </Button>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                  >
                    Flip Board
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={match.phase !== 'playing' || match.uciHistory.length === 0}
                    leftIcon={<Undo2 className="h-4 w-4" aria-hidden="true" />}
                    onClick={handleUndo}
                  >
                    Undo
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={match.phase !== 'playing' || match.pendingDrawBy !== null}
                    leftIcon={<Handshake className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setMatch((curr) => ({ ...curr, pendingDrawBy: activeTurn }))}
                  >
                    Offer Draw
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={match.phase !== 'playing'}
                    leftIcon={<Flag className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setConfirmAction('resign')}
                  >
                    Resign
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setConfirmAction('restart')}
                  >
                    Restart
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleCopyPgn()}
                  >
                    Copy PGN
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                    onClick={handleDownloadPgn}
                  >
                    Export PGN
                  </Button>
                </div>
              </CardContent>
            </Card>

            <MoveHistoryPanel moves={match.recordedMoves} collapsibleOnMobile />
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Resign / Restart */}
      <Dialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        title={confirmAction === 'resign' ? 'Confirm Resignation' : 'Restart Local Match?'}
        description={
          confirmAction === 'resign'
            ? `${activeTurn === 'w' ? match.whiteName : match.blackName} will resign this game.`
            : 'This will clear the current board and reset the match.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmAction === 'resign' ? 'destructive' : 'primary'}
              onClick={() => {
                if (confirmAction === 'resign') {
                  playChessSound('gameOver', preferences.soundEnabled);
                  setMatch((curr) => ({
                    ...curr,
                    phase: 'finished',
                    result: activeTurn === 'w' ? '0-1' : '1-0',
                    termination: 'resign',
                    pendingDrawBy: null,
                  }));
                } else {
                  startNewGame(match.whiteName, match.blackName, match.timeControlId);
                }
                setConfirmAction(null);
              }}
            >
              {confirmAction === 'resign' ? 'Resign Game' : 'Restart'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">
          Local games never affect competitive ratings.
        </p>
      </Dialog>

      {/* Game Result Dialog */}
      <Dialog
        open={!resultDismissed && match.phase === 'finished'}
        onClose={() => setResultDismissed(true)}
        title={`Game Over · ${match.result}`}
        description={formatTerminationLabel(match.termination)}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setResultDismissed(false);
                setMatch(INITIAL_MATCH);
              }}
            >
              New Setup
            </Button>
            <Button
              onClick={() => startNewGame(match.blackName, match.whiteName, match.timeControlId)}
            >
              Rematch (Swap Colors)
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-sm">
          <p>
            <strong>White:</strong> {match.whiteName} · <strong>Black:</strong> {match.blackName}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Local match — no rating changes applied.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => void handleCopyPgn()}>
              Copy PGN
            </Button>
            <Button size="sm" variant="secondary" onClick={handleDownloadPgn}>
              Download PGN
            </Button>
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Copy,
  Cpu,
  Download,
  Flag,
  History,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { TIME_CONTROL_PRESETS, type PromotionPiece, type Square } from '@chessmuse/contracts';
import {
  buildPgn,
  getCapturedPieces,
  getDrawClaimEligibility,
  replayUciHistory,
  resolveTimeoutResult,
  STANDARD_START_FEN,
  validateAndApplyMove,
  type GameResultCode,
  type RecordedMove,
  type TerminationReason,
} from '@chessmuse/chess-domain';
import { BOT_CHARACTERS, type BotCategory, type BotCharacter } from '@/features/bot/bots';
import { EngineControllerError, StockfishController } from '@/features/bot/stockfish-controller';
import {
  clearBotMatchHistory,
  loadBotMatchHistory,
  saveBotMatchRecord,
  type BotMatchRecord,
} from '@/features/bot/bot-history';
import { AppShell } from '@/components/layout/app-shell';
import { BotAvatar } from '@/components/bot/bot-avatar';
import { BotReplayDialog } from '@/components/bot/bot-replay-dialog';
import { ChessBoardView } from '@/components/chess/chess-board';
import { PlayerStrip } from '@/components/chess/player-strip';
import { MoveHistoryPanel } from '@/components/chess/move-history';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { usePreferences } from '@/lib/preferences';
import { playChessSound } from '@/lib/sound';

type BotTimeControlId = 'bullet_1_0' | 'blitz_3_2' | 'rapid_10_0' | 'untimed';
type ColorChoice = 'white' | 'black' | 'random';
type CategoryFilter = 'all' | BotCategory;

export type BotLifecycleState =
  'ENGINE_LOADING' | 'READY' | 'PLAYER_TURN' | 'BOT_THINKING' | 'GAME_OVER' | 'ENGINE_ERROR';

interface ActiveBotGame {
  readonly gameId: string;
  readonly bot: BotCharacter;
  readonly playerColor: 'w' | 'b';
  readonly timeControlId: BotTimeControlId;
  readonly baseMs: number;
  readonly incrementMs: number;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly uciHistory: readonly string[];
  readonly recordedMoves: readonly RecordedMove[];
  readonly lifecycle: BotLifecycleState;
  readonly result: GameResultCode;
  readonly termination: TerminationReason | null;
  readonly errorMessage: string | null;
  readonly startedAt: string;
}

const CATEGORIES: readonly { readonly id: CategoryFilter; readonly label: string }[] = [
  { id: 'all', label: 'All Bots' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'expert', label: 'Expert' },
];

function getTimeControlConfig(id: BotTimeControlId) {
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

function formatTermination(reason: TerminationReason | null): string {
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
    case 'threefold_claim':
      return 'Draw by threefold repetition';
    case 'fifty_move_claim':
      return 'Draw by 50-move rule';
    case 'fivefold':
      return 'Automatic draw by fivefold repetition';
    case 'seventyfive_move':
      return 'Automatic draw by 75-move rule';
    default:
      return 'Match complete';
  }
}

export default function BotPlayPage() {
  const { preferences, updatePreference } = usePreferences();
  const { pushToast } = useToast();

  // Selection & config state
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [selectedBot, setSelectedBot] = useState<BotCharacter>(
    BOT_CHARACTERS.find((b) => b.id === 'challenger') ?? BOT_CHARACTERS[0]!,
  );
  const [colorChoice, setColorChoice] = useState<ColorChoice>('white');
  const [timeControlId, setTimeControlId] = useState<BotTimeControlId>('rapid_10_0');

  // Active game state (null = selection screen)
  const [activeGame, setActiveGame] = useState<ActiveBotGame | null>(null);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [confirmAction, setConfirmAction] = useState<'resign' | 'restart' | null>(null);
  const [resultDismissed, setResultDismissed] = useState(false);

  // Local bot match history & replay
  const [historyState, setHistoryState] = useState(() => loadBotMatchHistory());
  const [replayRecord, setReplayRecord] = useState<BotMatchRecord | null>(null);

  const controllerRef = useRef<StockfishController | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const savedGamesRef = useRef<Set<string>>(new Set());

  const featuredBot = BOT_CHARACTERS.find((b) => b.id === 'challenger') ?? BOT_CHARACTERS[0]!;

  const filteredBots = useMemo(() => {
    if (categoryFilter === 'all') return BOT_CHARACTERS;
    return BOT_CHARACTERS.filter((b) => b.category === categoryFilter);
  }, [categoryFilter]);

  const cleanupController = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.terminate();
      controllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupController();
    };
  }, [cleanupController]);

  const persistCompletedMatch = useCallback(
    (game: ActiveBotGame) => {
      if (game.lifecycle !== 'GAME_OVER' || game.result === '*' || !game.termination) return;
      if (savedGamesRef.current.has(game.gameId)) return;
      savedGamesRef.current.add(game.gameId);

      const tc = getTimeControlConfig(game.timeControlId);
      const pgn = buildPgn(game.uciHistory, {
        event: `ChessMuse vs ${game.bot.name} (AI)`,
        white: game.playerColor === 'w' ? 'You' : `${game.bot.name} (AI)`,
        black: game.playerColor === 'b' ? 'You' : `${game.bot.name} (AI)`,
        result: game.result,
        timeControl:
          game.timeControlId === 'untimed' ? '-' : `${tc.baseMs / 1000}+${tc.incrementMs / 1000}`,
      });

      const res = saveBotMatchRecord({
        gameId: game.gameId,
        botId: game.bot.id,
        botName: game.bot.name,
        botCategory: game.bot.category,
        botDifficulty: game.bot.difficultyLabel,
        playerColor: game.playerColor,
        timeControlLabel: tc.label,
        baseMs: tc.baseMs,
        incrementMs: tc.incrementMs,
        startingFen: STANDARD_START_FEN,
        uciHistory: game.uciHistory,
        pgn,
        result: game.result,
        termination: game.termination,
        startedAt: game.startedAt,
        completedAt: new Date().toISOString(),
      });

      if (!res.ok && res.error === 'STORAGE_QUOTA_EXCEEDED') {
        pushToast('Browser storage full: could not save bot match history.', 'error');
      } else {
        setHistoryState(loadBotMatchHistory());
      }
    },
    [pushToast],
  );

  const launchBotMatch = useCallback(
    async (bot: BotCharacter, chosenColor: ColorChoice, tcId: BotTimeControlId) => {
      cleanupController();
      const resolvedPlayerColor: 'w' | 'b' =
        chosenColor === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : chosenColor === 'white'
            ? 'w'
            : 'b';
      const tc = getTimeControlConfig(tcId);
      const gameId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `bot-${Date.now()}`;

      setOrientation(resolvedPlayerColor === 'w' ? 'white' : 'black');
      setResultDismissed(false);

      const initialGame: ActiveBotGame = {
        gameId,
        bot,
        playerColor: resolvedPlayerColor,
        timeControlId: tcId,
        baseMs: tc.baseMs,
        incrementMs: tc.incrementMs,
        whiteMs: tc.baseMs,
        blackMs: tc.baseMs,
        uciHistory: [],
        recordedMoves: [],
        lifecycle: 'ENGINE_LOADING',
        result: '*',
        termination: null,
        errorMessage: null,
        startedAt: new Date().toISOString(),
      };
      setActiveGame(initialGame);

      const controller = new StockfishController();
      controllerRef.current = controller;

      try {
        await controller.init();
        controller.startNewGame();
      } catch (err) {
        const message =
          err instanceof EngineControllerError
            ? err.message
            : 'Failed to initialize Stockfish WebAssembly engine.';
        setActiveGame((curr) =>
          curr && curr.gameId === gameId
            ? { ...curr, lifecycle: 'ENGINE_ERROR', errorMessage: message }
            : curr,
        );
        return;
      }

      setActiveGame((curr) => {
        if (!curr || curr.gameId !== gameId) return curr;
        return {
          ...curr,
          lifecycle: resolvedPlayerColor === 'w' ? 'PLAYER_TURN' : 'BOT_THINKING',
        };
      });
    },
    [cleanupController],
  );

  // Trigger Stockfish move whenever lifecycle enters BOT_THINKING
  useEffect(() => {
    if (!activeGame || activeGame.lifecycle !== 'BOT_THINKING') return;
    const controller = controllerRef.current;
    if (!controller || !controller.ready) return;

    const currentGameId = activeGame.gameId;
    const botColor: 'w' | 'b' = activeGame.playerColor === 'w' ? 'b' : 'w';
    const remainingBotMs =
      activeGame.timeControlId === 'untimed'
        ? null
        : botColor === 'w'
          ? activeGame.whiteMs
          : activeGame.blackMs;

    let cancelled = false;

    void controller
      .requestMove({
        uciHistory: activeGame.uciHistory,
        bot: activeGame.bot,
        remainingBotMs,
      })
      .then((uciMove) => {
        if (cancelled) return;
        const from = uciMove.slice(0, 2) as Square;
        const to = uciMove.slice(2, 4) as Square;
        const promotion =
          uciMove.length === 5 ? (uciMove.slice(4, 5) as PromotionPiece) : undefined;

        setActiveGame((curr) => {
          if (!curr || curr.gameId !== currentGameId || curr.lifecycle !== 'BOT_THINKING') {
            return curr;
          }
          const validation = validateAndApplyMove(curr.uciHistory, { from, to, promotion });
          if (!validation.ok) {
            return {
              ...curr,
              lifecycle: 'ENGINE_ERROR',
              errorMessage: `Engine returned an illegal move (${uciMove}).`,
            };
          }

          const isUntimed = curr.timeControlId === 'untimed';
          const nextWhiteMs =
            botColor === 'w' && !isUntimed ? curr.whiteMs + curr.incrementMs : curr.whiteMs;
          const nextBlackMs =
            botColor === 'b' && !isUntimed ? curr.blackMs + curr.incrementMs : curr.blackMs;

          if (validation.terminalResult) {
            playChessSound('gameOver', preferences.soundEnabled);
          } else if (validation.isCheck) {
            playChessSound('check', preferences.soundEnabled);
          } else if (validation.move.captured) {
            playChessSound('capture', preferences.soundEnabled);
          } else {
            playChessSound('move', preferences.soundEnabled);
          }

          const nextState: ActiveBotGame = {
            ...curr,
            uciHistory: [...curr.uciHistory, validation.move.uci],
            recordedMoves: [...curr.recordedMoves, validation.move],
            whiteMs: nextWhiteMs,
            blackMs: nextBlackMs,
            lifecycle: validation.terminalResult ? 'GAME_OVER' : 'PLAYER_TURN',
            result: validation.terminalResult ? validation.terminalResult.result : '*',
            termination: validation.terminalResult ? validation.terminalResult.termination : null,
          };
          if (nextState.lifecycle === 'GAME_OVER') {
            persistCompletedMatch(nextState);
          }
          return nextState;
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof EngineControllerError && err.code === 'CANCELLED') return;
        const message =
          err instanceof EngineControllerError
            ? err.message
            : 'Stockfish engine failed during calculation.';
        setActiveGame((curr) =>
          curr && curr.gameId === currentGameId && curr.lifecycle === 'BOT_THINKING'
            ? { ...curr, lifecycle: 'ENGINE_ERROR', errorMessage: message }
            : curr,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activeGame, persistCompletedMatch, preferences.soundEnabled]);

  // Monotonic clock ticker (runs only during PLAYER_TURN or BOT_THINKING, never during ENGINE_LOADING)
  useEffect(() => {
    if (
      !activeGame ||
      activeGame.timeControlId === 'untimed' ||
      (activeGame.lifecycle !== 'PLAYER_TURN' && activeGame.lifecycle !== 'BOT_THINKING')
    ) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const prev = lastTickRef.current ?? now;
      const elapsed = Math.max(0, Math.round(now - prev));
      lastTickRef.current = now;

      setActiveGame((curr) => {
        if (
          !curr ||
          curr.timeControlId === 'untimed' ||
          (curr.lifecycle !== 'PLAYER_TURN' && curr.lifecycle !== 'BOT_THINKING')
        ) {
          return curr;
        }
        const turn = replayUciHistory(curr.uciHistory).turn();
        const nextWhite = turn === 'w' ? Math.max(0, curr.whiteMs - elapsed) : curr.whiteMs;
        const nextBlack = turn === 'b' ? Math.max(0, curr.blackMs - elapsed) : curr.blackMs;

        if ((turn === 'w' && nextWhite === 0) || (turn === 'b' && nextBlack === 0)) {
          controllerRef.current?.cancelSearch();
          const outcome = resolveTimeoutResult(curr.uciHistory, turn);
          playChessSound('gameOver', preferences.soundEnabled);
          const finished: ActiveBotGame = {
            ...curr,
            whiteMs: nextWhite,
            blackMs: nextBlack,
            lifecycle: 'GAME_OVER',
            result: outcome.result,
            termination: outcome.termination,
          };
          persistCompletedMatch(finished);
          return finished;
        }

        return { ...curr, whiteMs: nextWhite, blackMs: nextBlack };
      });
    }, 100);

    return () => window.clearInterval(timer);
  }, [activeGame, persistCompletedMatch, preferences.soundEnabled]);

  const handlePlayerMove = useCallback(
    (move: { from: Square; to: Square; promotion?: PromotionPiece }): boolean => {
      if (!activeGame || activeGame.lifecycle !== 'PLAYER_TURN') return false;
      const validation = validateAndApplyMove(activeGame.uciHistory, move);
      if (!validation.ok) return false;

      const isUntimed = activeGame.timeControlId === 'untimed';
      const nextWhiteMs =
        activeGame.playerColor === 'w' && !isUntimed
          ? activeGame.whiteMs + activeGame.incrementMs
          : activeGame.whiteMs;
      const nextBlackMs =
        activeGame.playerColor === 'b' && !isUntimed
          ? activeGame.blackMs + activeGame.incrementMs
          : activeGame.blackMs;

      if (validation.terminalResult) {
        playChessSound('gameOver', preferences.soundEnabled);
      } else if (validation.isCheck) {
        playChessSound('check', preferences.soundEnabled);
      } else if (validation.move.captured) {
        playChessSound('capture', preferences.soundEnabled);
      } else {
        playChessSound('move', preferences.soundEnabled);
      }

      const nextState: ActiveBotGame = {
        ...activeGame,
        uciHistory: [...activeGame.uciHistory, validation.move.uci],
        recordedMoves: [...activeGame.recordedMoves, validation.move],
        whiteMs: nextWhiteMs,
        blackMs: nextBlackMs,
        lifecycle: validation.terminalResult ? 'GAME_OVER' : 'BOT_THINKING',
        result: validation.terminalResult ? validation.terminalResult.result : '*',
        termination: validation.terminalResult ? validation.terminalResult.termination : null,
      };
      setActiveGame(nextState);
      if (nextState.lifecycle === 'GAME_OVER') {
        persistCompletedMatch(nextState);
      }
      return true;
    },
    [activeGame, persistCompletedMatch, preferences.soundEnabled],
  );

  const handleReturnToSelection = () => {
    cleanupController();
    setActiveGame(null);
  };

  // Selection Screen
  if (!activeGame) {
    return (
      <AppShell>
        <div className="flex flex-col gap-8">
          <header className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Play Against AI</h1>
              <Badge tone="primary" icon={<Cpu className="h-3.5 w-3.5" aria-hidden="true" />}>
                Stockfish 19 WASM · Free
              </Badge>
            </div>
            <p className="max-w-2xl text-sm text-[var(--text-muted)]">
              All 11 ChessMuse AI opponents run locally inside your browser using a single-threaded
              Web Worker. Bot games are unrated and never impersonate human players.
            </p>
          </header>

          {/* Featured Opponent + Game Config */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-6 lg:col-span-8">
              {/* Featured Bot */}
              <Card elevated>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      tone="primary"
                      icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Featured AI Opponent
                    </Badge>
                    <Badge tone="neutral">Free</Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-4">
                    <BotAvatar bot={featuredBot} size={56} />
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-[var(--text)]">{featuredBot.name}</h2>
                        <Badge tone="info">AI Bot</Badge>
                      </div>
                      <p className="text-sm font-medium text-[var(--primary)]">
                        {featuredBot.difficultyLabel} · {featuredBot.playingStyle}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {featuredBot.personality}
                      </p>
                    </div>
                  </div>
                  <Button
                    onClick={() => {
                      setSelectedBot(featuredBot);
                      void launchBotMatch(featuredBot, colorChoice, timeControlId);
                    }}
                    leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
                  >
                    Play {featuredBot.name}
                  </Button>
                </CardContent>
              </Card>

              {/* Category Filters */}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Difficulty filter">
                {CATEGORIES.map((cat) => (
                  <Button
                    key={cat.id}
                    size="sm"
                    variant={categoryFilter === cat.id ? 'primary' : 'outline'}
                    onClick={() => setCategoryFilter(cat.id)}
                  >
                    {cat.label}
                  </Button>
                ))}
              </div>

              {/* Bot Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {filteredBots.map((bot) => {
                  const isSelected = selectedBot.id === bot.id;
                  return (
                    <Card key={bot.id} interactive selected={isSelected}>
                      <CardHeader>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <BotAvatar bot={bot} size={44} />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <CardTitle className="text-base">{bot.name}</CardTitle>
                                <Badge tone="info">AI</Badge>
                              </div>
                              <p className="text-xs font-medium text-[var(--primary)]">
                                {bot.difficultyLabel}
                              </p>
                            </div>
                          </div>
                          <Badge tone="neutral" className="capitalize">
                            {bot.category}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3">
                        <p className="text-xs text-[var(--text-muted)]">{bot.personality}</p>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[var(--text-muted)]">
                            Style: {bot.playingStyle}
                          </span>
                          <span className="font-medium text-[var(--success)]">Free</span>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant={isSelected ? 'primary' : 'secondary'}
                            className="flex-1"
                            onClick={() => setSelectedBot(bot)}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedBot(bot);
                              void launchBotMatch(bot, colorChoice, timeControlId);
                            }}
                          >
                            Play
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Selected Bot & Match Configuration */}
            <aside className="lg:col-span-4">
              <Card className="sticky top-6">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <BotAvatar bot={selectedBot} size={48} />
                    <div>
                      <CardTitle>{selectedBot.name} (AI Bot)</CardTitle>
                      <CardDescription>{selectedBot.difficultyLabel}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <p className="text-xs text-[var(--text-muted)]">
                    Note: Difficulty targets are approximate and not calibrated FIDE or online Elo
                    ratings.
                  </p>

                  <Select
                    label="Your Colour"
                    value={colorChoice}
                    onChange={(e) => setColorChoice(e.target.value as ColorChoice)}
                    options={[
                      { value: 'white', label: 'White (move first)' },
                      { value: 'black', label: 'Black (bot moves first)' },
                      { value: 'random', label: 'Random' },
                    ]}
                  />

                  <Select
                    label="Time Control"
                    value={timeControlId}
                    onChange={(e) => setTimeControlId(e.target.value as BotTimeControlId)}
                    options={[
                      { value: 'bullet_1_0', label: 'Bullet · 1 + 0' },
                      { value: 'blitz_3_2', label: 'Blitz · 3 + 2' },
                      { value: 'rapid_10_0', label: 'Rapid · 10 + 0' },
                      { value: 'untimed', label: 'Untimed' },
                    ]}
                  />

                  <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
                    <span className="font-semibold text-[var(--text)]">Assistance &amp; Audio</span>
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="text-[var(--text-muted)]">Legal move indicators</span>
                      <input
                        type="checkbox"
                        checked={preferences.showLegalMoves}
                        onChange={(e) => updatePreference('showLegalMoves', e.target.checked)}
                        className="h-4 w-4 accent-[var(--action)]"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="text-[var(--text-muted)]">Board coordinates</span>
                      <input
                        type="checkbox"
                        checked={preferences.showCoordinates}
                        onChange={(e) => updatePreference('showCoordinates', e.target.checked)}
                        className="h-4 w-4 accent-[var(--action)]"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="text-[var(--text-muted)]">Sound effects</span>
                      <input
                        type="checkbox"
                        checked={preferences.soundEnabled}
                        onChange={(e) => updatePreference('soundEnabled', e.target.checked)}
                        className="h-4 w-4 accent-[var(--action)]"
                      />
                    </label>
                  </div>

                  <Button
                    size="lg"
                    leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void launchBotMatch(selectedBot, colorChoice, timeControlId)}
                  >
                    Start Game vs {selectedBot.name}
                  </Button>
                </CardContent>
              </Card>
            </aside>
          </div>

          {/* Local Bot Match History */}
          <section aria-labelledby="bot-history-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <h2 id="bot-history-heading" className="text-lg font-semibold text-[var(--text)]">
                  Completed AI Matches (Device Local)
                </h2>
              </div>
              {historyState.records.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    clearBotMatchHistory();
                    setHistoryState(loadBotMatchHistory());
                  }}
                >
                  Clear History
                </Button>
              ) : null}
            </div>

            {historyState.corrupted ? (
              <p className="text-xs text-[var(--warning)]">
                Some corrupted local bot history entries were ignored.
              </p>
            ) : null}

            {historyState.records.length === 0 ? (
              <EmptyState
                title="No completed AI games yet"
                description="Completed games against ChessMuse bots are saved locally on your device for replay and PGN export."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {historyState.records.map((rec) => (
                  <Card key={rec.gameId}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-sm">vs {rec.botName} (AI)</CardTitle>
                        <Badge tone="neutral">{rec.result}</Badge>
                      </div>
                      <CardDescription>
                        {rec.botDifficulty} · {rec.timeControlLabel} · {rec.termination}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button size="sm" variant="outline" onClick={() => setReplayRecord(rec)}>
                        Replay ({rec.uciHistory.length} ply)
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>

        <BotReplayDialog record={replayRecord} onClose={() => setReplayRecord(null)} />
      </AppShell>
    );
  }

  // Active Bot Match View
  const chessState = replayUciHistory(activeGame.uciHistory);
  const activeTurn = chessState.turn();
  const isUntimed = activeGame.timeControlId === 'untimed';
  const captured = getCapturedPieces(activeGame.uciHistory);
  const drawEligibility = getDrawClaimEligibility(activeGame.uciHistory);
  const lastUci = activeGame.uciHistory[activeGame.uciHistory.length - 1];
  const lastMoveCoords = lastUci
    ? { from: lastUci.slice(0, 2) as Square, to: lastUci.slice(2, 4) as Square }
    : null;

  const botColor: 'w' | 'b' = activeGame.playerColor === 'w' ? 'b' : 'w';
  const topColor = orientation === 'white' ? 'b' : 'w';
  const bottomColor = orientation === 'white' ? 'w' : 'b';

  const topIsBot = topColor === botColor;
  const bottomIsBot = bottomColor === botColor;

  const pgnText = buildPgn(activeGame.uciHistory, {
    event: `ChessMuse vs ${activeGame.bot.name} (AI)`,
    white: activeGame.playerColor === 'w' ? 'You' : `${activeGame.bot.name} (AI)`,
    black: activeGame.playerColor === 'b' ? 'You' : `${activeGame.bot.name} (AI)`,
    result: activeGame.result,
    timeControl: isUntimed ? '-' : `${activeGame.baseMs / 1000}+${activeGame.incrementMs / 1000}`,
  });

  const statusText =
    activeGame.lifecycle === 'ENGINE_LOADING'
      ? 'Initializing Stockfish WASM...'
      : activeGame.lifecycle === 'ENGINE_ERROR'
        ? 'Engine Error'
        : activeGame.lifecycle === 'GAME_OVER'
          ? `Game Over · ${activeGame.result}`
          : activeGame.lifecycle === 'BOT_THINKING'
            ? `${activeGame.bot.name} (AI) is thinking...`
            : 'Your turn';

  return (
    <AppShell suppressBottomNav>
      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-12 xl:items-start xl:gap-6">
        {/* Board Column */}
        <div className="flex flex-col items-center gap-3 xl:col-span-8">
          <div className="w-full max-w-[720px]">
            <PlayerStrip
              name={
                topIsBot
                  ? `${activeGame.bot.name} · AI Bot (${activeGame.bot.difficultyLabel})`
                  : 'You'
              }
              color={topColor}
              isActive={
                (activeGame.lifecycle === 'PLAYER_TURN' ||
                  activeGame.lifecycle === 'BOT_THINKING') &&
                activeTurn === topColor
              }
              remainingMs={topColor === 'w' ? activeGame.whiteMs : activeGame.blackMs}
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
            boardId="bot-play-board"
            uciHistory={activeGame.uciHistory}
            orientation={orientation}
            disabled={activeGame.lifecycle !== 'PLAYER_TURN'}
            lastMove={lastMoveCoords}
            onAttemptMove={handlePlayerMove}
            statusAnnouncement={statusText}
          />

          <div className="w-full max-w-[720px]">
            <PlayerStrip
              name={
                bottomIsBot
                  ? `${activeGame.bot.name} · AI Bot (${activeGame.bot.difficultyLabel})`
                  : 'You'
              }
              color={bottomColor}
              isActive={
                (activeGame.lifecycle === 'PLAYER_TURN' ||
                  activeGame.lifecycle === 'BOT_THINKING') &&
                activeTurn === bottomColor
              }
              remainingMs={bottomColor === 'w' ? activeGame.whiteMs : activeGame.blackMs}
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

        {/* Right / Bottom Panel */}
        <div className="flex flex-col gap-4 xl:col-span-4">
          {activeGame.lifecycle === 'ENGINE_ERROR' ? (
            <ErrorState
              title="Stockfish Engine Error"
              description={
                activeGame.errorMessage ?? 'The browser chess engine encountered an error.'
              }
              onRetry={() =>
                void launchBotMatch(activeGame.bot, colorChoice, activeGame.timeControlId)
              }
            />
          ) : null}

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <BotAvatar bot={activeGame.bot} size={36} />
                  <div>
                    <CardTitle className="text-base">{statusText}</CardTitle>
                    <CardDescription>
                      {activeGame.bot.name} · {activeGame.bot.difficultyLabel}
                    </CardDescription>
                  </div>
                </div>
                <Badge tone="info">AI Bot</Badge>
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-3">
              {activeGame.lifecycle === 'ENGINE_LOADING' ||
              activeGame.lifecycle === 'BOT_THINKING' ? (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--primary)]/40 bg-[var(--action)]/15 px-3 py-2 text-xs text-[var(--text)]"
                >
                  <Loader2
                    className="h-4 w-4 animate-spin text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>
                    {activeGame.lifecycle === 'ENGINE_LOADING'
                      ? 'Loading Stockfish WASM worker...'
                      : `${activeGame.bot.name} is calculating a move...`}
                  </span>
                </div>
              ) : null}

              {drawEligibility.canClaim && activeGame.lifecycle === 'PLAYER_TURN' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const term = drawEligibility.threefoldCurrent
                      ? 'threefold_claim'
                      : 'fifty_move_claim';
                    playChessSound('gameOver', preferences.soundEnabled);
                    const finished: ActiveBotGame = {
                      ...activeGame,
                      lifecycle: 'GAME_OVER',
                      result: '1/2-1/2',
                      termination: term,
                    };
                    setActiveGame(finished);
                    persistCompletedMatch(finished);
                  }}
                >
                  Claim Draw ({drawEligibility.threefoldCurrent ? 'Threefold' : '50-Move'})
                </Button>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                >
                  Flip Board
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={
                    activeGame.lifecycle !== 'PLAYER_TURN' &&
                    activeGame.lifecycle !== 'BOT_THINKING'
                  }
                  leftIcon={<Flag className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setConfirmAction('resign')}
                >
                  Resign
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setConfirmAction('restart')}
                >
                  Restart
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                  onClick={handleReturnToSelection}
                >
                  Change Bot
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(pgnText);
                      pushToast('PGN copied to clipboard.', 'success');
                    } catch {
                      pushToast('Could not copy PGN.', 'error');
                    }
                  }}
                >
                  Copy PGN
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `chessmuse-vs-${activeGame.bot.id}.pgn`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Export PGN
                </Button>
              </div>
            </CardContent>
          </Card>

          <MoveHistoryPanel moves={activeGame.recordedMoves} collapsibleOnMobile />
        </div>
      </div>

      {/* Confirm Resign / Restart */}
      <Dialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        title={confirmAction === 'resign' ? 'Resign vs AI?' : 'Restart Bot Match?'}
        description={
          confirmAction === 'resign'
            ? `Concede this match to ${activeGame.bot.name}?`
            : 'This will cancel any active calculation and start a fresh board.'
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
                  controllerRef.current?.cancelSearch();
                  playChessSound('gameOver', preferences.soundEnabled);
                  const finished: ActiveBotGame = {
                    ...activeGame,
                    lifecycle: 'GAME_OVER',
                    result: activeGame.playerColor === 'w' ? '0-1' : '1-0',
                    termination: 'resign',
                  };
                  setActiveGame(finished);
                  persistCompletedMatch(finished);
                } else {
                  void launchBotMatch(
                    activeGame.bot,
                    activeGame.playerColor === 'w' ? 'white' : 'black',
                    activeGame.timeControlId,
                  );
                }
                setConfirmAction(null);
              }}
            >
              {confirmAction === 'resign' ? 'Resign' : 'Restart'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">
          AI bot matches are unrated and never affect competitive leaderboards.
        </p>
      </Dialog>

      {/* Game Over Dialog */}
      <Dialog
        open={!resultDismissed && activeGame.lifecycle === 'GAME_OVER'}
        onClose={() => setResultDismissed(true)}
        title={`Game Over · ${activeGame.result}`}
        description={`${formatTermination(activeGame.termination)} vs ${activeGame.bot.name} (AI)`}
        footer={
          <>
            <Button variant="outline" onClick={handleReturnToSelection}>
              Change Bot
            </Button>
            <Button
              onClick={() =>
                void launchBotMatch(
                  activeGame.bot,
                  activeGame.playerColor === 'w' ? 'black' : 'white',
                  activeGame.timeControlId,
                )
              }
            >
              Rematch (Swap Colors)
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-muted)]">
          Completed AI match saved locally. No competitive Elo rating changes applied.
        </p>
      </Dialog>
    </AppShell>
  );
}

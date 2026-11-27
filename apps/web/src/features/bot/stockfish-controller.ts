import { replayUciHistory, STANDARD_START_FEN } from '@chessmuse/chess-domain';
import type { BotCharacter } from './bots';
import {
  computeBoundedMoveTimeMs,
  formatGoCommand,
  formatPositionCommand,
  formatSetOptionCommand,
  isValidUciMoveFormat,
  parseUciLine,
} from './uci';

export type EngineErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'INIT_FAILED'
  | 'INIT_TIMEOUT'
  | 'WORKER_CRASH'
  | 'SEARCH_TIMEOUT'
  | 'INVALID_ENGINE_MOVE'
  | 'CANCELLED';

export class EngineControllerError extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export type WorkerFactory = () => WorkerLike;

export const DEFAULT_STOCKFISH_SCRIPT = '/engine/stockfish-19-lite-single.js';

function defaultWorkerFactory(): WorkerLike {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    throw new EngineControllerError(
      'UNSUPPORTED_BROWSER',
      'Web Workers are not supported in this browser.',
    );
  }
  if (typeof WebAssembly === 'undefined') {
    throw new EngineControllerError(
      'UNSUPPORTED_BROWSER',
      'WebAssembly is not supported in this browser.',
    );
  }
  return new Worker(DEFAULT_STOCKFISH_SCRIPT);
}

interface PendingSearch {
  readonly searchId: number;
  readonly bot: BotCharacter;
  readonly uciHistory: readonly string[];
  readonly initialFen: string;
  readonly candidates: Map<number, string>;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly resolve: (uciMove: string) => void;
  readonly reject: (err: EngineControllerError) => void;
}

export interface StockfishControllerOptions {
  readonly workerFactory?: WorkerFactory;
  readonly initTimeoutMs?: number;
  readonly randomFn?: () => number;
}

export class StockfishController {
  private readonly workerFactory: WorkerFactory;
  private readonly initTimeoutMs: number;
  private readonly randomFn: () => number;

  private worker: WorkerLike | null = null;
  private isReadyState = false;
  private terminated = false;
  private currentSearchId = 0;
  private pendingSearch: PendingSearch | null = null;

  private initResolve: (() => void) | null = null;
  private initReject: ((err: EngineControllerError) => void) | null = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private uciOkReceived = false;

  constructor(options: StockfishControllerOptions = {}) {
    this.workerFactory = options.workerFactory ?? defaultWorkerFactory;
    this.initTimeoutMs = options.initTimeoutMs ?? 20_000;
    this.randomFn = options.randomFn ?? Math.random;
  }

  get ready(): boolean {
    return this.isReadyState && !this.terminated && this.worker !== null;
  }

  async init(): Promise<void> {
    if (this.terminated) {
      throw new EngineControllerError('INIT_FAILED', 'Engine controller has been terminated.');
    }
    if (this.ready) return;

    try {
      this.worker = this.workerFactory();
    } catch (err) {
      if (err instanceof EngineControllerError) throw err;
      throw new EngineControllerError(
        'INIT_FAILED',
        err instanceof Error ? err.message : 'Failed to create Stockfish Web Worker.',
      );
    }

    this.uciOkReceived = false;
    this.isReadyState = false;

    this.worker.onmessage = (event) => {
      const line = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      this.handleWorkerLine(line);
    };

    this.worker.onerror = (event) => {
      const msg = event?.message || 'Stockfish Web Worker encountered an error.';
      this.failAllPending(new EngineControllerError('WORKER_CRASH', msg));
    };

    await new Promise<void>((resolve, reject) => {
      this.initResolve = resolve;
      this.initReject = reject;
      this.initTimer = setTimeout(() => {
        this.failInit(
          new EngineControllerError(
            'INIT_TIMEOUT',
            'Stockfish engine timed out while initializing WebAssembly.',
          ),
        );
      }, this.initTimeoutMs);

      this.worker?.postMessage('uci');
    });
  }

  startNewGame(): void {
    this.cancelSearch();
    if (this.worker && this.isReadyState) {
      this.worker.postMessage('ucinewgame');
      this.worker.postMessage('isready');
    }
  }

  cancelSearch(): void {
    this.currentSearchId += 1;
    if (this.pendingSearch) {
      const pending = this.pendingSearch;
      this.pendingSearch = null;
      clearTimeout(pending.timer);
      this.worker?.postMessage('stop');
      pending.reject(new EngineControllerError('CANCELLED', 'Engine search cancelled.'));
    }
  }

  async requestMove(params: {
    readonly uciHistory: readonly string[];
    readonly initialFen?: string;
    readonly bot: BotCharacter;
    readonly remainingBotMs: number | null;
  }): Promise<string> {
    if (!this.ready || !this.worker) {
      throw new EngineControllerError('INIT_FAILED', 'Stockfish engine is not ready.');
    }

    this.cancelSearch();

    const searchId = ++this.currentSearchId;
    const initialFen = params.initialFen ?? STANDARD_START_FEN;
    const moveTimeMs = computeBoundedMoveTimeMs(params.remainingBotMs, params.bot.maxMoveTimeMs);
    const timeoutGuardMs = Math.max(moveTimeMs + 5000, 10_000);

    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingSearch?.searchId !== searchId) return;
        this.pendingSearch = null;
        this.worker?.postMessage('stop');
        reject(
          new EngineControllerError(
            'SEARCH_TIMEOUT',
            'Stockfish engine exceeded maximum allowed response time.',
          ),
        );
      }, timeoutGuardMs);

      this.pendingSearch = {
        searchId,
        bot: params.bot,
        uciHistory: params.uciHistory,
        initialFen,
        candidates: new Map<number, string>(),
        timer,
        resolve,
        reject,
      };

      this.worker?.postMessage(formatSetOptionCommand('Skill Level', params.bot.skillLevel));
      this.worker?.postMessage(formatSetOptionCommand('MultiPV', params.bot.multiPv));
      this.worker?.postMessage(formatPositionCommand(params.uciHistory, initialFen));
      this.worker?.postMessage(
        formatGoCommand({
          depth: params.bot.depth,
          moveTimeMs,
        }),
      );
    });
  }

  terminate(): void {
    this.terminated = true;
    this.isReadyState = false;
    this.cancelSearch();
    this.clearInitTimers();
    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // Ignore postMessage errors during shutdown.
      }
      this.worker.terminate();
      this.worker = null;
    }
  }

  private handleWorkerLine(line: string): void {
    const parsed = parseUciLine(line);

    if (parsed.type === 'uciok') {
      if (!this.uciOkReceived) {
        this.uciOkReceived = true;
        this.worker?.postMessage('isready');
      }
      return;
    }

    if (parsed.type === 'readyok') {
      if (!this.isReadyState) {
        this.isReadyState = true;
        this.clearInitTimers();
        const resolve = this.initResolve;
        this.initResolve = null;
        this.initReject = null;
        resolve?.();
      }
      return;
    }

    if (parsed.type === 'info') {
      if (this.pendingSearch && parsed.pvMove) {
        const idx = parsed.multipv ?? 1;
        this.pendingSearch.candidates.set(idx, parsed.pvMove);
      }
      return;
    }

    if (parsed.type === 'bestmove') {
      const pending = this.pendingSearch;
      if (!pending || pending.searchId !== this.currentSearchId) {
        // Stale bestmove from an earlier cancelled search: discard safely.
        return;
      }

      this.pendingSearch = null;
      clearTimeout(pending.timer);

      const chosenMove = this.selectCalibratedLegalMove(pending, parsed.move);
      if (!chosenMove) {
        pending.reject(
          new EngineControllerError(
            'INVALID_ENGINE_MOVE',
            `Engine returned an invalid or illegal move (${parsed.move}).`,
          ),
        );
        return;
      }

      pending.resolve(chosenMove);
    }
  }

  /**
   * Ensures the chosen move is 100% legal in chess-domain, while applying calibrated
   * MultiPV / legal-move selection for Beginner bots (200-600) so they play human-like
   * inaccuracies without ever making an illegal move.
   */
  private selectCalibratedLegalMove(pending: PendingSearch, bestMove: string): string | null {
    const chess = replayUciHistory(pending.uciHistory, pending.initialFen);
    const legalUcis = new Set(
      chess.moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`),
    );

    if (!isValidUciMoveFormat(bestMove) || !legalUcis.has(bestMove)) {
      return null;
    }

    if (pending.bot.inaccuracyRate > 0 && this.randomFn() < pending.bot.inaccuracyRate) {
      const legalCandidates = Array.from(pending.candidates.values()).filter((m) =>
        legalUcis.has(m),
      );
      if (legalCandidates.length > 1) {
        const pickIdx = Math.min(
          legalCandidates.length - 1,
          1 + Math.floor(this.randomFn() * (legalCandidates.length - 1)),
        );
        const alt = legalCandidates[pickIdx];
        if (alt && legalUcis.has(alt)) return alt;
      }
      const allLegal = Array.from(legalUcis);
      if (allLegal.length > 1 && pending.bot.targetDifficulty === 200) {
        const randomIdx = Math.floor(this.randomFn() * allLegal.length);
        return allLegal[randomIdx] ?? bestMove;
      }
    }

    return bestMove;
  }

  private clearInitTimers(): void {
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
  }

  private failInit(err: EngineControllerError): void {
    this.clearInitTimers();
    this.isReadyState = false;
    const reject = this.initReject;
    this.initResolve = null;
    this.initReject = null;
    reject?.(err);
  }

  private failAllPending(err: EngineControllerError): void {
    this.failInit(err);
    if (this.pendingSearch) {
      const pending = this.pendingSearch;
      this.pendingSearch = null;
      clearTimeout(pending.timer);
      pending.reject(err);
    }
  }
}

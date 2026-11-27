import { describe, expect, it } from 'vitest';
import { getBotById } from './bots';
import {
  EngineControllerError,
  StockfishController,
  type WorkerLike,
} from './stockfish-controller';

class FakeStockfishWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly received: string[] = [];
  terminated = false;

  postMessage(message: unknown): void {
    const cmd = String(message);
    this.received.push(cmd);

    if (cmd === 'uci') {
      queueMicrotask(() => this.emit('uciok'));
    } else if (cmd === 'isready') {
      queueMicrotask(() => this.emit('readyok'));
    }
  }

  emit(line: string): void {
    this.onmessage?.({ data: line } as MessageEvent<unknown>);
  }

  crash(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('StockfishController Integration (Worker Lifecycle)', () => {
  it('initializes UCI handshake, handles human->bot move, and cleans up on terminate', async () => {
    const worker = new FakeStockfishWorker();
    const controller = new StockfishController({ workerFactory: () => worker });

    await controller.init();
    expect(controller.ready).toBe(true);
    expect(worker.received).toContain('uci');
    expect(worker.received).toContain('isready');

    const challenger = getBotById('challenger')!;
    const movePromise = controller.requestMove({
      uciHistory: ['e2e4'],
      bot: challenger,
      remainingBotMs: 600_000,
    });

    worker.emit('bestmove e7e5');
    await expect(movePromise).resolves.toBe('e7e5');

    controller.terminate();
    expect(worker.terminated).toBe(true);
    expect(controller.ready).toBe(false);
  });

  it('rejects stale bestmove responses after search cancellation', async () => {
    const worker = new FakeStockfishWorker();
    const controller = new StockfishController({ workerFactory: () => worker });
    await controller.init();

    const knight = getBotById('knight')!;
    const firstSearch = controller.requestMove({
      uciHistory: [],
      bot: knight,
      remainingBotMs: null,
    });

    controller.cancelSearch();
    await expect(firstSearch).rejects.toMatchObject({ code: 'CANCELLED' });

    // Late bestmove from cancelled search should be silently ignored, not crash
    worker.emit('bestmove d2d4');
    expect(worker.received).toContain('stop');
  });

  it('rejects illegal moves returned by a faulty engine', async () => {
    const worker = new FakeStockfishWorker();
    const controller = new StockfishController({ workerFactory: () => worker });
    await controller.init();

    const master = getBotById('master')!;
    const promise = controller.requestMove({
      uciHistory: [],
      bot: master,
      remainingBotMs: null,
    });

    worker.emit('bestmove e1e8'); // Illegal king teleport
    await expect(promise).rejects.toBeInstanceOf(EngineControllerError);
    await expect(promise).rejects.toMatchObject({ code: 'INVALID_ENGINE_MOVE' });
  });

  it('propagates worker crashes cleanly', async () => {
    const worker = new FakeStockfishWorker();
    const controller = new StockfishController({ workerFactory: () => worker });
    await controller.init();

    const promise = controller.requestMove({
      uciHistory: [],
      bot: getBotById('master')!,
      remainingBotMs: null,
    });

    worker.crash('Simulated WASM abort');
    await expect(promise).rejects.toMatchObject({ code: 'WORKER_CRASH' });
  });
});

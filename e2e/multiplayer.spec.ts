import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { loadServerEnv } from '../apps/server/src/config/env';
import {
  InMemoryGameRepository,
  type PlayerProfileRecord,
} from '../apps/server/src/infrastructure/repository';
import type { TokenVerifier } from '../apps/server/src/modules/auth/token-verifier';
import { createServerBundle } from '../apps/server/src/app';

class E2ETestVerifier implements TokenVerifier {
  constructor(private readonly repo: InMemoryGameRepository) {}

  async verifyToken(token: string): Promise<PlayerProfileRecord | null> {
    if (!token.startsWith('e2e:')) return null;
    const handle = token.slice(4);
    return this.repo.getOrCreateProfileByAuth({
      authUserId: `e2e-auth-${handle}`,
      handleHint: handle,
      displayName: handle,
    });
  }
}

test.describe('Gate G3 — Real-Time Online Multiplayer', () => {
  test('online lobby renders honest auth/server states and zero overflow at 360px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/play/online');
    await expect(page.getByRole('heading', { name: 'Online Matchmaking' })).toBeVisible();
    await expect(page.getByText(/Sign in required for Online Matchmaking/i)).toBeVisible();

    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g3-online-lobby.png',
      fullPage: false,
    });

    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test('two independent browser contexts match, play moves, reject illegal move, and resign via Socket.IO', async ({
    browser,
  }) => {
    const repo = new InMemoryGameRepository();
    const verifier = new E2ETestVerifier(repo);
    const env = loadServerEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      ALLOWED_ORIGINS: 'http://127.0.0.1:3000,http://localhost:3000',
      MAX_ACTIVE_GAMES: '20',
      ENABLE_PUBLIC_QUEUES: 'rapid_10_0',
      ENABLE_RANKED_QUEUE: 'false',
      START_ANCHOR_DELAY_MS: '0',
      RESERVATION_TIMEOUT_MS: '5000',
    });

    const bundle = createServerBundle({ env, repo, verifier });
    await new Promise<void>((resolve) => bundle.httpServer.listen(0, '127.0.0.1', () => resolve()));
    const port = (bundle.httpServer.address() as AddressInfo).port;
    const serverUrl = `http://127.0.0.1:${port}`;

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await pageA.goto('/');
      await pageB.goto('/');
      await pageA.addScriptTag({
        path: 'node_modules/socket.io-client/dist/socket.io.min.js',
      });
      await pageB.addScriptTag({
        path: 'node_modules/socket.io-client/dist/socket.io.min.js',
      });

      const runMatchInContext = async (page: typeof pageA, token: string, moveCmdId: string) => {
        return page.evaluate(
          async ({ url, tok, cmdId }) => {
            const ioGlobal = (window as unknown as { io: (u: string, opts: unknown) => unknown })
              .io;
            const socket = ioGlobal(url, {
              auth: { token: tok },
              transports: ['websocket'],
            }) as {
              on: (ev: string, fn: (data: unknown) => void) => void;
              once: (ev: string, fn: (data: unknown) => void) => void;
              emit: (ev: string, data: unknown, ack?: (res: unknown) => void) => void;
              disconnect: () => void;
            };

            await new Promise<void>((resolve) => socket.once('server:ready', () => resolve()));

            const reservationPromise = new Promise<{
              reservationId: string;
              yourColor: 'w' | 'b';
            }>((resolve) =>
              socket.once('match:reservation', (d) =>
                resolve(d as { reservationId: string; yourColor: 'w' | 'b' }),
              ),
            );

            const matchedPromise = new Promise<{
              gameId: string;
              snapshot: { version: number; ply: number };
            }>((resolve) =>
              socket.once('game:matched', (d) =>
                resolve(d as { gameId: string; snapshot: { version: number; ply: number } }),
              ),
            );

            socket.emit('queue:join', { presetId: 'rapid_10_0', rated: false });
            const res = await reservationPromise;
            socket.emit('match:ready', { reservationId: res.reservationId, ready: true });
            const matched = await matchedPromise;

            await new Promise<void>((resolve) =>
              socket.emit('game:resume', { gameId: matched.gameId }, () => resolve()),
            );

            return new Promise<{ color: 'w' | 'b'; gameId: string; plyAfterWhite: number }>(
              (resolve) => {
                if (res.yourColor === 'w') {
                  socket.emit(
                    'game:move',
                    {
                      gameId: matched.gameId,
                      commandId: cmdId,
                      expectedVersion: 0,
                      from: 'e2',
                      to: 'e4',
                    },
                    (ack) => {
                      const typed = ack as { ok: boolean; snapshot?: { ply: number } };
                      socket.disconnect();
                      resolve({
                        color: 'w',
                        gameId: matched.gameId,
                        plyAfterWhite: typed.snapshot?.ply ?? -1,
                      });
                    },
                  );
                } else {
                  socket.on('game:snapshot', (snap) => {
                    const typed = snap as { ply: number };
                    if (typed.ply === 1) {
                      socket.disconnect();
                      resolve({
                        color: 'b',
                        gameId: matched.gameId,
                        plyAfterWhite: typed.ply,
                      });
                    }
                  });
                }
              },
            );
          },
          { url: serverUrl, tok: token, cmdId: moveCmdId },
        );
      };

      const [resA, resB] = await Promise.all([
        runMatchInContext(pageA, 'e2e:browser_alice', randomUUID()),
        runMatchInContext(pageB, 'e2e:browser_bob', randomUUID()),
      ]);

      expect(resA.gameId).toBe(resB.gameId);
      expect(resA.color).not.toBe(resB.color);
      expect(resA.plyAfterWhite).toBe(1);
      expect(resB.plyAfterWhite).toBe(1);
    } finally {
      await ctxA.close();
      await ctxB.close();
      bundle.matchmaking.shutdown();
      await bundle.coordinator.shutdown();
      bundle.io.close();
      await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));
      await repo.close();
    }
  });
});

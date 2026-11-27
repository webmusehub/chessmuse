import { randomUUID } from 'node:crypto';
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

const SCRATCH_DIR =
  'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch';

test.describe('Gate G4 — Friend Matches, Profiles, Leaderboards, History & Replay', () => {
  test('renders honest unauthenticated/empty states and zero horizontal overflow at 360px', async ({
    page,
  }) => {
    const routes = [
      { path: '/play/friend', heading: 'Play with a Friend', shot: 'g4-friend-lobby.png' },
      { path: '/leaderboards', heading: 'Leaderboards', shot: 'g4-leaderboards.png' },
      { path: '/history', heading: 'Match History', shot: 'g4-history.png' },
    ];

    for (const r of routes) {
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(r.path);
      await expect(page.getByRole('heading', { name: r.heading })).toBeVisible();
      await page.screenshot({ path: `${SCRATCH_DIR}/${r.shot}`, fullPage: false });

      await page.setViewportSize({ width: 360, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  });

  test('displays live invitation landing, public profile, leaderboard, and interactive replay from backend', async ({
    page,
  }) => {
    const repo = new InMemoryGameRepository();
    const verifier = new E2ETestVerifier(repo);
    const env = loadServerEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      ALLOWED_ORIGINS: 'http://127.0.0.1:3000,http://localhost:3000',
      MAX_ACTIVE_GAMES: '30',
      ENABLE_PUBLIC_QUEUES: 'rapid_10_0,blitz_3_2,bullet_1_0',
      ENABLE_RANKED_QUEUE: 'true',
      START_ANCHOR_DELAY_MS: '0',
    });

    const bundle = createServerBundle({ env, repo, verifier });
    let listening = false;
    try {
      await new Promise<void>((resolve, reject) => {
        bundle.httpServer.once('error', reject);
        bundle.httpServer.listen(3001, '127.0.0.1', () => {
          listening = true;
          resolve();
        });
      });
    } catch {
      test.skip(true, 'Port 3001 is already in use');
      return;
    }

    try {
      const alice = await verifier.verifyToken('e2e:alice_e2e');
      const bob = await verifier.verifyToken('e2e:bob_e2e');
      expect(alice && bob).toBeTruthy();

      const snapshot = await bundle.coordinator.createMatchedGame({
        whiteId: alice!.id,
        blackId: bob!.id,
        presetId: 'blitz_3_2',
        mode: 'public',
        rated: true,
      });
      await bundle.coordinator.submitMove(alice!.id, {
        gameId: snapshot.gameId,
        commandId: randomUUID(),
        expectedVersion: 0,
        from: 'f2',
        to: 'f3',
      });
      await bundle.coordinator.submitMove(bob!.id, {
        gameId: snapshot.gameId,
        commandId: randomUUID(),
        expectedVersion: 1,
        from: 'e7',
        to: 'e5',
      });
      await bundle.coordinator.submitMove(alice!.id, {
        gameId: snapshot.gameId,
        commandId: randomUUID(),
        expectedVersion: 2,
        from: 'g2',
        to: 'g4',
      });
      await bundle.coordinator.submitMove(bob!.id, {
        gameId: snapshot.gameId,
        commandId: randomUUID(),
        expectedVersion: 3,
        from: 'd8',
        to: 'h4',
      });

      const invite = await repo.createInvitation({
        creatorId: alice!.id,
        presetId: 'rapid_10_0',
        colorPreference: 'white',
      });

      await page.setViewportSize({ width: 1280, height: 860 });

      await page.goto(`/invite/${invite.token}`);
      await expect(page.getByText('Private Match Invitation')).toBeVisible();
      await expect(page.getByText('@alice_e2e')).toBeVisible();
      await page.screenshot({ path: `${SCRATCH_DIR}/g4-invite-landing.png`, fullPage: false });

      await page.goto('/leaderboards');
      await expect(page.getByText('@bob_e2e')).toBeVisible();
      await expect(page.getByText('1216')).toBeVisible();
      await page.screenshot({
        path: `${SCRATCH_DIR}/g4-leaderboard-populated.png`,
        fullPage: false,
      });

      await page.goto('/profile/bob_e2e');
      await expect(page.getByRole('heading', { name: 'bob_e2e' })).toBeVisible();
      await expect(page.getByText('1216').first()).toBeVisible();
      await page.screenshot({ path: `${SCRATCH_DIR}/g4-profile.png`, fullPage: false });

      await page.goto(`/games/${snapshot.gameId}`);
      await expect(page.getByText('Ply 4 / 4')).toBeVisible();
      await expect(page.getByText('Rating Changes')).toBeVisible();
      await page.getByRole('button', { name: 'First position' }).click();
      await expect(page.getByText('Ply 0 / 4')).toBeVisible();
      await page.getByRole('button', { name: 'Next move' }).click();
      await expect(page.getByText('Ply 1 / 4')).toBeVisible();
      await page.screenshot({ path: `${SCRATCH_DIR}/g4-replay.png`, fullPage: false });
    } finally {
      if (listening) {
        bundle.matchmaking.shutdown();
        await bundle.coordinator.shutdown();
        bundle.io.close();
        await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));
      }
      await repo.close();
    }
  });
});

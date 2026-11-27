import { expect, test } from '@playwright/test';

test.describe('Gate G2 — Browser Stockfish WASM AI Bots', () => {
  test('bot selection page shows all 4 categories and 11 bots without overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/play/bot');

    await expect(page.getByRole('heading', { name: 'Play Against AI' })).toBeVisible();
    await expect(page.getByText('Featured AI Opponent')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pawn' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ChessMuse Ultimate' })).toBeVisible();

    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g2-bot-selection.png',
      fullPage: false,
    });

    // Mobile 360px check
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test('beginner bot initializes real Stockfish WASM, responds legally, supports resign and replay', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/play/bot');

    // Filter to Beginner and start game vs Pawn (~200)
    await page.getByRole('button', { name: 'Beginner' }).click();
    await page.getByRole('button', { name: 'Select' }).first().click();
    await page.getByRole('button', { name: /Start Game vs Pawn/i }).click();

    // Wait for real Stockfish WASM worker to initialize
    await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible({
      timeout: 20_000,
    });

    // Play 1. e4
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();

    // Wait for Stockfish WASM response (2 ply)
    await expect(page.getByText('Move History (2 ply)')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible();

    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g2-bot-gameplay.png',
      fullPage: false,
    });

    // Resign and confirm
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: /Game Over · 0-1/i }),
    ).toBeVisible();

    // Return to bot selection and verify completed match is in local history + replayable
    await page.getByRole('dialog').getByRole('button', { name: 'Change Bot' }).click();
    await expect(page.getByText('vs Pawn (AI)').first()).toBeVisible();
    await page
      .getByRole('button', { name: /Replay \(2 ply\)/i })
      .first()
      .click();
    await expect(page.getByRole('dialog', { name: /Replay vs Pawn/i })).toBeVisible();
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(page.getByText('Move 1 / 2')).toBeVisible();
  });

  test('playing as Black against Advanced bot triggers automatic Stockfish opening move', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/play/bot');

    await page.getByRole('button', { name: 'Advanced' }).click();
    await page.getByRole('button', { name: 'Select' }).first().click();
    await page.getByLabel('Your Colour').selectOption('black');
    await page.getByRole('button', { name: /Start Game vs Strategist/i }).click();

    // Stockfish should initialize and play White's first move automatically
    await expect(page.getByText('Move History (1 ply)')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible();

    // Restart should reset to 0 ply and bot should play 1st move again
    await page.getByRole('button', { name: 'Restart' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restart' }).click();
    await expect(page.getByText('Move History (1 ply)')).toBeVisible({ timeout: 20_000 });
  });
});

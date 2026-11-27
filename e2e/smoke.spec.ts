import { expect, test } from '@playwright/test';

test.describe('Gate G1 — Frontend & Local Chess E2E', () => {
  test('landing page loads at 360px and 1280px without horizontal overflow and navigates to local 1v1', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Play. Learn. Compete. Free.' })).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Four Ways to Play' })).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g1-landing.png',
      fullPage: false,
    });
    await page
      .getByRole('link', { name: /Play Local 1v1/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/play\/local/);
  });

  test('authentication screens render honest states without fake login', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to ChessMuse' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();

    await page.goto('/register');
    await expect(
      page.getByRole('heading', { name: 'Create your ChessMuse account' }),
    ).toBeVisible();

    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: 'Forgot password' })).toBeVisible();

    await page.goto('/onboarding');
    await expect(page.getByText(/Sign in required for onboarding/i)).toBeVisible();
  });

  test('dashboard and settings pages render and persist preferences', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'Play Chess' })).toBeVisible();
    await expect(page.getByText('No online matches recorded')).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g1-dashboard.png',
      fullPage: false,
    });

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Forest' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Forest' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('local 1v1 supports legal moves, illegal rejection, Fools Mate checkmate, and restart', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/play/local');
    await page.getByRole('button', { name: 'Start Local Match' }).click();

    // Verify initial White to move
    await expect(page.getByRole('heading', { name: 'White to move' })).toBeVisible();

    // Attempt illegal move: click e1 then e4 -> should remain White to move (0 ply)
    await page.locator('[data-square="e1"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.getByText('Move History (0 ply)')).toBeVisible();

    // Play Fool's Mate: 1. f3 e5 2. g4 Qh4#
    await page.locator('[data-square="f2"]').click();
    await page.locator('[data-square="f3"]').click();
    await expect(page.getByText('Move History (1 ply)')).toBeVisible();

    await page.locator('[data-square="e7"]').click();
    await page.locator('[data-square="e5"]').click();

    await page.locator('[data-square="g2"]').click();
    await page.locator('[data-square="g4"]').click();

    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/334baff2-aa94-449e-9fe3-2b3edeecdb68/scratch/g1-local-play.png',
      fullPage: false,
    });

    await page.locator('[data-square="d8"]').click();
    await page.locator('[data-square="h4"]').click();

    // Checkmate result dialog should appear
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText(/Game Over · 0-1/i)).toBeVisible();
    await expect(page.getByText('Checkmate').first()).toBeVisible();

    // Rematch resets board to 0 ply
    await page.getByRole('button', { name: /Rematch/i }).click();
    await expect(page.getByText('Move History (0 ply)')).toBeVisible();

    // Keyboard move: focus board (defaults to e2), press Enter to select e2, ArrowUp x2 to e4, Enter to move e2-e4
    const board = page.getByRole('application', { name: /Interactive chessboard/i });
    await board.focus();
    await board.press('Enter');
    await board.press('ArrowUp');
    await board.press('ArrowUp');
    await board.press('Enter');
    await expect(page.getByText('Move History (1 ply)')).toBeVisible();

    // Undo restores 0 ply
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Move History (0 ply)')).toBeVisible();
  });

  test('local 1v1 has no horizontal overflow at 360px mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/play/local');
    await page.getByRole('button', { name: 'Start Local Match' }).click();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
  });
});

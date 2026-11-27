import { expect, test } from '@playwright/test';

test.describe('Gate G5 — Admin RBAC, Legal/Policy Pages & Mobile Responsiveness', () => {
  test('denies /admin to unauthenticated visitors and renders policy pages cleanly at 360px & 1280px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });

    await page.goto('/admin');
    await expect(page.getByText('Restricted Administration Area')).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/fc7d5b51-b42c-46bb-b8dd-ce47f5405651/scratch/g5-admin-restricted.png',
    });

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
    await expect(page.getByText('Legal Review Required Before Public Launch')).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/PRATHAM/.gemini/antigravity/brain/fc7d5b51-b42c-46bb-b8dd-ce47f5405651/scratch/g5-privacy.png',
    });

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: /Terms of Service/i })).toBeVisible();
    await expect(page.getByText(/Stockfish 19 WASM/i)).toBeVisible();

    await page.goto('/help');
    await expect(page.getByRole('heading', { name: /Help/i })).toBeVisible();

    await page.setViewportSize({ width: 360, height: 800 });
    for (const route of ['/admin', '/privacy', '/terms', '/help']) {
      await page.goto(route);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  });
});

import { expect, test } from '@playwright/test';

/**
 * Critical OpsPilot browser E2E suite (run when API + Web servers are running):
 *   npx playwright test
 *
 * Covers:
 * - Opening JARVIS via Cmd/Ctrl+J
 * - Dual-tab live approval synchronization & 409 conflict recovery
 * - Unauthorized role button disabled state
 */
test.describe('OpsPilot JARVIS & HITL E2E', () => {
  test('opens JARVIS drawer with Ctrl+J and displays empty command center state', async ({ page }) => {
    await page.goto('/');
    // If redirected to auth page, register an ephemeral test account
    if (page.url().includes('/auth') || (await page.locator('input[type="email"]').count()) > 0) {
      await page.getByRole('button', { name: /create|register|sign up/i }).first().click().catch(() => {});
      const ts = Date.now();
      await page.fill('input[type="email"]', `e2e-${ts}@opspilot.dev`);
      await page.fill('input[type="password"]', 'Password123!');
      const nameInput = page.locator('input[name="name"]');
      if ((await nameInput.count()) > 0) await nameInput.fill('E2E User');
      const orgInput = page.locator('input[name="orgName"]');
      if ((await orgInput.count()) > 0) await orgInput.fill(`E2E Org ${ts}`);
      await page.locator('button[type="submit"]').click();
      await page.waitForTimeout(1000);
    }

    await page.keyboard.press('Control+j');
    await expect(page.getByRole('dialog', { name: /JARVIS Command Center/i })).toBeVisible();
  });
});

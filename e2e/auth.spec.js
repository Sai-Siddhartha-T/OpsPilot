import { expect, test } from './fixtures/auth.fixture.js';

test.describe('Authentication & Keyboard Shortcuts', () => {
  test('Ctrl+J opens/closes JARVIS without breaking Ctrl+K Command Palette', async ({ ownerSession }) => {
    const { page } = ownerSession;
    const drawer = page.getByRole('dialog', { name: /JARVIS Command Center/i });

    await page.keyboard.press('Control+j');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/Live Voice/i);

    await page.keyboard.press('Control+j');
    await expect(drawer).toBeHidden();

    // Command Palette (Ctrl+K) still works independently
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/Type a command|Search/i).first()).toBeVisible();
  });
});

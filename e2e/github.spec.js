import { expect, test } from './fixtures/auth.fixture.js';

test.describe('GitHub Intelligence Page', () => {
  test('renders GitHub Intelligence view and links an installation cleanly', async ({ ownerSession }) => {
    const { page, auth, wsId } = ownerSession;

    // Link a test installation scoped to this isolated org/workspace
    const linkStatus = await page.evaluate(
      async ({ token, orgId, workspaceId }) => {
        const res = await fetch('/api/v1/github/installations/link', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'x-org-id': orgId,
          },
          body: JSON.stringify({
            installationId: 880000 + Math.floor(Math.random() * 9000),
            workspaceId,
            accountLogin: 'e2e-gh-org',
          }),
        });
        return res.status;
      },
      { token: auth.accessToken, orgId: auth.orgId, workspaceId: wsId }
    );
    expect(linkStatus).toBe(201);

    await page.getByRole('link', { name: 'GitHub Intel' }).click();
    await expect(page.locator('body')).toContainText(/GitHub/i);
  });
});

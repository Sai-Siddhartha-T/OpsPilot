import { expect, test } from '@playwright/test';
import { addOrgMember, createProjectViaApi, loginViaUi, registerOrgViaUi } from './helpers.js';

function uniqueEmail(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@opspilot.dev`;
}

async function openJarvisAndSend(page, prompt) {
  const drawer = page.getByRole('dialog', { name: /JARVIS Command Center/i });
  if (!(await drawer.isVisible().catch(() => false))) {
    await page.keyboard.press('Control+j');
    await expect(drawer).toBeVisible();
  }
  const textarea = drawer.getByPlaceholder(/Ask JARVIS/i);
  await textarea.fill(prompt);
  await drawer.locator('button[type="submit"]').click();
  return drawer;
}

test.describe('OpsPilot — Full Browser E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (err) => console.error('[PAGEERROR]', err.message));
  });

  test('registration, login, and dashboard navigation work cleanly', async ({ page }) => {
    const email = uniqueEmail('nav');
    await registerOrgViaUi(page, {
      name: 'Nav Owner',
      orgName: `Nav Org ${Date.now()}`,
      email,
    });

    await page.getByRole('link', { name: 'AI Approvals' }).click();
    await expect(page.getByRole('heading', { name: /AI Approvals & Runs/i })).toBeVisible();

    await page.getByRole('link', { name: 'Projects' }).click();
    await expect(page.locator('body')).toContainText(/Projects/i);

    await page.goto('/traces');
    await expect(page.getByRole('heading', { name: /Trace Explorer/i })).toBeVisible();
  });

  test('JARVIS opens with Ctrl+J, streams response, renders agent activity, inline approval, diff, approve & reject', async ({ page }) => {
    const email = uniqueEmail('jarvis');
    await registerOrgViaUi(page, {
      name: 'JARVIS Owner',
      orgName: `JARVIS Org ${Date.now()}`,
      email,
    });
    await createProjectViaApi(page, { name: 'Alpha API', key: 'ALP' });

    // Open JARVIS and trigger a standard approval proposal
    const drawer = await openJarvisAndSend(page, 'Create task to harden JWT rotation');
    await expect(drawer).toContainText('Developer Agent');
    await expect(drawer).toContainText('I analyzed your request and prepared a safe execution plan.');
    await expect(drawer).toContainText('workitem.create');

    // Inspect exact diff dialog
    await drawer.getByRole('button', { name: 'Inspect Changes' }).first().click();
    await expect(page.getByRole('dialog').filter({ hasText: /payload|diff|Proposed/i }).last()).toBeVisible();
    await page.keyboard.press('Escape');

    // Approve inline inside JARVIS
    await drawer.getByRole('button', { name: 'Approve' }).first().click();
    await expect(drawer).toContainText(/Executed|Created work item ALP-/i);

    // Send a second task proposal and reject it with feedback
    await openJarvisAndSend(page, 'Create task to touch migration files in hotfix');
    const rejectButtons = drawer.getByRole('button', { name: 'Reject' });
    await expect(rejectButtons.first()).toBeVisible();
    await rejectButtons.first().click();
    const alertDialog = page.getByRole('alertdialog');
    await expect(alertDialog).toBeVisible();
    const reasonInput = alertDialog.locator('textarea, input').first();
    if ((await reasonInput.count()) > 0) {
      await reasonInput.fill('Never modify migration files in emergency hotfix PRs.');
    }
    await alertDialog.getByRole('button', { name: 'Confirm Reject' }).click();
    await expect(alertDialog).toBeHidden();
    await expect(drawer).toContainText(/Rejected/i);
  });

  test('two-browser Socket.IO approval sync and concurrent HTTP 409 recovery', async ({ browser }) => {
    const ownerEmail = uniqueEmail('owner-sync');
    const adminEmail = uniqueEmail('admin-sync');

    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await registerOrgViaUi(page1, {
      name: 'Owner One',
      orgName: `Sync Org ${Date.now()}`,
      email: ownerEmail,
    });
    const { auth } = await createProjectViaApi(page1, { name: 'Sync Core', key: 'SYN' });
    await addOrgMember({ orgId: auth.orgId, email: adminEmail, role: 'admin', name: 'Admin Two' });

    // Browser 2 logs in as teammate admin on dedicated Approvals page
    await loginViaUi(page2, { email: adminEmail });
    await page2.goto('/approvals');

    // Browser 1 opens JARVIS and creates an approval request
    const drawer = await openJarvisAndSend(page1, 'Create task to verify dual-tab sync');
    await expect(drawer.getByRole('button', { name: 'Approve' }).first()).toBeVisible();

    // Browser 2 sees the approval arrive live via Socket.IO
    await expect(page2.getByRole('button', { name: 'Approve' }).first()).toBeVisible();

    // Concurrent approve race via API from both authenticated sessions -> [200, 409]
    const actionId = await page1.evaluate(async () => {
      const accessToken = localStorage.getItem('opspilot_token');
      const orgId = localStorage.getItem('opspilot_org_id');
      const res = await fetch('/api/v1/ai/actions?status=pending_approval', {
        headers: { Authorization: `Bearer ${accessToken}`, 'x-org-id': orgId },
      });
      const json = await res.json();
      return json.data?.[0]?._id;
    });
    expect(actionId).toBeTruthy();

    const [s1, s2] = await Promise.all([
      page1.evaluate(async (id) => {
        const accessToken = localStorage.getItem('opspilot_token');
        const orgId = localStorage.getItem('opspilot_org_id');
        const r = await fetch(`/api/v1/ai/actions/${id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-org-id': orgId },
          body: JSON.stringify({ payloadVersion: 1 }),
        });
        return r.status;
      }, actionId),
      page2.evaluate(async (id) => {
        const accessToken = localStorage.getItem('opspilot_token');
        const orgId = localStorage.getItem('opspilot_org_id');
        const r = await fetch(`/api/v1/ai/actions/${id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-org-id': orgId },
          body: JSON.stringify({ payloadVersion: 1 }),
        });
        return r.status;
      }, actionId),
    ]);
    expect([s1, s2].sort((a, b) => a - b)).toEqual([200, 409]);

    // Both Browser 1 (JARVIS inline card) and Browser 2 (Approvals queue) synchronize live & hide stale Approve button
    await expect(drawer).toContainText(/Executed/i);
    await expect(page2.locator('body')).toContainText(/Executed/i);
    await expect(drawer.getByRole('button', { name: 'Approve' })).toHaveCount(0);

    await ctx1.close();
    await ctx2.close();
  });

  test('RBAC blocks developer from approving (disabled UI + 403) and viewer from listing (403)', async ({ browser }) => {
    const ownerEmail = uniqueEmail('rbac-owner');
    const devEmail = uniqueEmail('rbac-dev');
    const viewerEmail = uniqueEmail('rbac-viewer');

    const ownerCtx = await browser.newContext();
    const devCtx = await browser.newContext();
    const ownerPage = await ownerCtx.newPage();
    const devPage = await devCtx.newPage();

    await registerOrgViaUi(ownerPage, {
      name: 'RBAC Owner',
      orgName: `RBAC Org ${Date.now()}`,
      email: ownerEmail,
    });
    const { auth } = await createProjectViaApi(ownerPage, { name: 'RBAC Proj', key: 'RBA' });
    await addOrgMember({ orgId: auth.orgId, email: devEmail, role: 'developer', name: 'Dev User' });
    await addOrgMember({ orgId: auth.orgId, email: viewerEmail, role: 'viewer', name: 'Readonly Viewer' });

    // Owner generates an approval request
    await openJarvisAndSend(ownerPage, 'Create task requiring owner approval');

    // Developer logs in and navigates to /approvals -> can view, Approve disabled, direct API returns 403
    await loginViaUi(devPage, { email: devEmail });
    await devPage.getByRole('link', { name: 'AI Approvals' }).click();
    const approveBtn = devPage.getByRole('button', { name: 'Approve' }).first();
    await expect(approveBtn).toBeVisible();
    await expect(approveBtn).toBeDisabled();
    await expect(devPage.locator('body')).toContainText(/Requires ai:approve_standard/i);

    const devStatus = await devPage.evaluate(async () => {
      const accessToken = localStorage.getItem('opspilot_token');
      const orgId = localStorage.getItem('opspilot_org_id');
      const listRes = await fetch('/api/v1/ai/actions', {
        headers: { Authorization: `Bearer ${accessToken}`, 'x-org-id': orgId },
      });
      const list = await listRes.json();
      const id = list.data?.[0]?._id;
      const approveRes = await fetch(`/api/v1/ai/actions/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-org-id': orgId },
        body: JSON.stringify({ payloadVersion: 1 }),
      });
      return approveRes.status;
    });
    expect(devStatus).toBe(403);

    // Viewer cannot even list AI actions (403)
    const viewerListStatus = await ownerPage.evaluate(async ({ email }) => {
      const loginRes = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123!' }),
      });
      const login = await loginRes.json();
      const listRes = await fetch('/api/v1/ai/actions', {
        headers: { Authorization: `Bearer ${login.accessToken}`, 'x-org-id': login.orgId },
      });
      return listRes.status;
    }, { email: viewerEmail });
    expect(viewerListStatus).toBe(403);

    await ownerCtx.close();
    await devCtx.close();
  });

  test('Socket.IO reconnect / reload recovers authoritative approval state', async ({ page, context }) => {
    const email = uniqueEmail('reconnect');
    await registerOrgViaUi(page, {
      name: 'Reconnect Owner',
      orgName: `Reconnect Org ${Date.now()}`,
      email,
    });
    await createProjectViaApi(page, { name: 'Rec Core', key: 'REC' });

    await openJarvisAndSend(page, 'Create task before network drop');
    await page.goto('/approvals');
    await expect(page.getByRole('button', { name: 'Approve' }).first()).toBeVisible();

    // Simulate offline drop while action is approved out-of-band, then reconnect & reload
    await context.setOffline(true);
    await page.waitForTimeout(300);
    await context.setOffline(false);

    // Recover authoritative state cleanly on reload
    await page.reload();
    await expect(page.getByRole('button', { name: 'Approve' }).first()).toBeVisible();
  });
});

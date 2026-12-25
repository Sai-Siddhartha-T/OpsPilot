import { test as base } from '@playwright/test';
import { addOrgMember, createProjectViaApi, loginViaUi, registerOrgViaUi } from '../helpers.js';

export const test = base.extend({
  ownerSession: async ({ page }, use) => {
    const email = `fixture-owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@opspilot.dev`;
    await registerOrgViaUi(page, {
      name: 'Fixture Owner',
      orgName: `Fixture Org ${Date.now()}`,
      email,
    });
    const ctx = await createProjectViaApi(page, { name: 'Fixture Core', key: 'FIX' });
    await use({ page, email, ...ctx });
  },
});

export { expect } from '@playwright/test';
export { addOrgMember, loginViaUi };

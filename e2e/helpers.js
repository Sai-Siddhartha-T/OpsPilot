export const API_URL = 'http://127.0.0.1:4000';

export async function registerOrgViaUi(page, { name, orgName, email, password = 'Password123!' }) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Register Org' }).click();
  await page.getByPlaceholder('Ada Lovelace').fill(name);
  await page.getByPlaceholder('Acme Engineering').fill(orgName);
  await page.getByPlaceholder('you@company.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Create organization' }).click();
  await page.getByRole('banner').getByRole('button', { name: /^(Open )?JARVIS$/i }).waitFor({ state: 'visible', timeout: 15_000 });
}

export async function loginViaUi(page, { email, password = 'Password123!' }) {
  await page.goto('/');
  await page.getByPlaceholder('you@company.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.getByRole('banner').getByRole('button', { name: /^(Open )?JARVIS$/i }).waitFor({ state: 'visible', timeout: 15_000 });
}

export async function getAuthFromPage(page) {
  return page.evaluate(() => ({
    accessToken: localStorage.getItem('opspilot_token'),
    orgId: localStorage.getItem('opspilot_org_id'),
  }));
}

export async function createProjectViaApi(page, { name = 'E2E Core', key = 'E2E' } = {}) {
  return page.evaluate(
    async ({ projectName, projectKey }) => {
      const accessToken = localStorage.getItem('opspilot_token');
      const orgId = localStorage.getItem('opspilot_org_id');
      const wsRes = await fetch('/api/v1/orgs/workspaces', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'x-org-id': orgId,
        },
      });
      const wsData = await wsRes.json();
      const wsId = wsData.data?.[0]?._id;
      const projRes = await fetch('/api/v1/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-org-id': orgId,
        },
        body: JSON.stringify({ workspaceId: wsId, name: projectName, key: projectKey }),
      });
      const proj = await projRes.json();
      if (!projRes.ok) {
        throw new Error(`createProjectViaApi failed (${projRes.status}): ${JSON.stringify(proj)}`);
      }
      return { auth: { accessToken, orgId }, wsId, project: proj.data };
    },
    { projectName: name, projectKey: key }
  );
}

export async function addOrgMember({ orgId, email, role = 'viewer', name = 'E2E Member', password = 'Password123!' }) {
  const res = await fetch(`${API_URL}/__e2e__/add-member`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orgId, email, role, name, password }),
  });
  if (!res.ok) throw new Error(`Failed to add E2E member: ${res.status}`);
  return res.json();
}

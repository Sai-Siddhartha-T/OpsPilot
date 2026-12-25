import { getInstallationToken, isGitHubAppConfigured } from './github.js';

const GITHUB_API = 'https://api.github.com';

/**
 * Fetch recent GitHub Actions workflow runs for a repository using the GitHub App installation token.
 */
export async function fetchWorkflowRuns(installationId, owner, repo, perPage = 10) {
  if (!isGitHubAppConfigured()) {
    throw new Error('GitHub App is not configured');
  }
  const token = await getInstallationToken(installationId);
  const url = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=${perPage}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`GitHub Actions API returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return (data.workflow_runs || []).map((run) => ({
    id: run.id,
    name: run.name,
    status: run.status,
    conclusion: run.conclusion,
    headBranch: run.head_branch,
    headSha: run.head_sha?.slice(0, 7),
    event: run.event,
    htmlUrl: run.html_url,
    createdAt: run.created_at,
    updatedAt: run.updated_at,
  }));
}

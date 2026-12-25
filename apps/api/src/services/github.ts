import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../../');

const GITHUB_API = 'https://api.github.com';

interface CachedToken {
  token: string;
  expiresAtMs: number;
}

const tokenCache = new Map<number, CachedToken>();

export function verifyWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signatureHeader, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function loadPrivateKey(): string {
  if (!env.GITHUB_PRIVATE_KEY_PATH) {
    throw new Error('GITHUB_PRIVATE_KEY_PATH is not configured');
  }
  const resolved = path.isAbsolute(env.GITHUB_PRIVATE_KEY_PATH)
    ? env.GITHUB_PRIVATE_KEY_PATH
    : path.resolve(REPO_ROOT, env.GITHUB_PRIVATE_KEY_PATH);
  if (!fs.existsSync(resolved)) {
    throw new Error(`GitHub App private key file not found at ${resolved}`);
  }
  return fs.readFileSync(resolved, 'utf8');
}

export function isGitHubAppConfigured(): boolean {
  if (!env.GITHUB_APP_ID || !env.GITHUB_PRIVATE_KEY_PATH) return false;
  const resolved = path.isAbsolute(env.GITHUB_PRIVATE_KEY_PATH)
    ? env.GITHUB_PRIVATE_KEY_PATH
    : path.resolve(REPO_ROOT, env.GITHUB_PRIVATE_KEY_PATH);
  return fs.existsSync(resolved);
}

export function createAppJwt(): string {
  if (!env.GITHUB_APP_ID) {
    throw new Error('GITHUB_APP_ID is not configured');
  }
  const privateKey = loadPrivateKey();
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    {
      iat: now - 60,
      exp: now + 9 * 60,
      iss: env.GITHUB_APP_ID,
    },
    privateKey,
    { algorithm: 'RS256' }
  );
}

export async function getInstallationToken(installationId: number): Promise<string> {
  const cached = tokenCache.get(installationId);
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached.token;
  }

  const appJwt = createAppJwt();
  const res = await fetch(`${GITHUB_API}/app/installations/${installationId}/access_tokens`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${appJwt}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub token exchange failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { token: string; expires_at: string };
  tokenCache.set(installationId, {
    token: data.token,
    expiresAtMs: new Date(data.expires_at).getTime(),
  });
  return data.token;
}

export interface GitHubRepoPayload {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  private: boolean;
  default_branch: string;
  language: string | null;
  description: string | null;
  open_issues_count: number;
  stargazers_count: number;
  html_url: string;
}

export interface GitHubPrPayload {
  id: number;
  number: number;
  title: string;
  state: 'open' | 'closed';
  draft: boolean;
  user: { login: string };
  head: { ref: string };
  base: { ref: string };
  html_url: string;
  merged_at: string | null;
  updated_at: string;
}

export async function fetchInstallationRepositories(
  installationId: number
): Promise<GitHubRepoPayload[]> {
  const token = await getInstallationToken(installationId);
  const res = await fetch(`${GITHUB_API}/installation/repositories?per_page=50`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch installation repositories (${res.status})`);
  }
  const data = (await res.json()) as { repositories: GitHubRepoPayload[] };
  return data.repositories ?? [];
}

export async function fetchRepositoryPullRequests(
  installationId: number,
  owner: string,
  repo: string
): Promise<GitHubPrPayload[]> {
  const token = await getInstallationToken(installationId);
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=20`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch PRs for ${owner}/${repo} (${res.status})`);
  }
  return (await res.json()) as GitHubPrPayload[];
}

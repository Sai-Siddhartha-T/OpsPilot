import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../../');
const GITHUB_API = 'https://api.github.com';
const tokenCache = new Map();
export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
        return false;
    }
    const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signatureHeader, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) {
        return false;
    }
    return crypto.timingSafeEqual(sigBuf, expBuf);
}
function loadPrivateKey() {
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
export function isGitHubAppConfigured() {
    if (!env.GITHUB_APP_ID || !env.GITHUB_PRIVATE_KEY_PATH)
        return false;
    const resolved = path.isAbsolute(env.GITHUB_PRIVATE_KEY_PATH)
        ? env.GITHUB_PRIVATE_KEY_PATH
        : path.resolve(REPO_ROOT, env.GITHUB_PRIVATE_KEY_PATH);
    return fs.existsSync(resolved);
}
export function createAppJwt() {
    if (!env.GITHUB_APP_ID) {
        throw new Error('GITHUB_APP_ID is not configured');
    }
    const privateKey = loadPrivateKey();
    const now = Math.floor(Date.now() / 1000);
    return jwt.sign({
        iat: now - 60,
        exp: now + 9 * 60,
        iss: env.GITHUB_APP_ID,
    }, privateKey, { algorithm: 'RS256' });
}
export async function getInstallationToken(installationId) {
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
    const data = (await res.json());
    tokenCache.set(installationId, {
        token: data.token,
        expiresAtMs: new Date(data.expires_at).getTime(),
    });
    return data.token;
}
export async function fetchInstallationRepositories(installationId) {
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
    const data = (await res.json());
    return data.repositories ?? [];
}
export async function fetchRepositoryPullRequests(installationId, owner, repo) {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=20`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        throw new Error(`Failed to fetch PRs for ${owner}/${repo} (${res.status})`);
    }
    return (await res.json());
}

export async function fetchRepositoryReadme(installationId, owner, repo) {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        return { found: false, status: res.status, content: null, htmlUrl: null, sha: null };
    }
    const data = await res.json();
    const decoded = data.content && data.encoding === 'base64'
        ? Buffer.from(data.content, 'base64').toString('utf8').slice(0, 4000)
        : '';
    return {
        found: true,
        status: 200,
        path: data.path || 'README.md',
        sha: data.sha || null,
        htmlUrl: data.html_url || null,
        content: decoded,
    };
}

export async function fetchAppMetadata() {
    const appJwt = createAppJwt();
    const res = await fetch(`${GITHUB_API}/app`, {
        headers: {
            Authorization: `Bearer ${appJwt}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        throw new Error(`Failed to fetch GitHub App metadata (${res.status})`);
    }
    return res.json();
}

export async function fetchInstallationDetails(installationId) {
    const appJwt = createAppJwt();
    const res = await fetch(`${GITHUB_API}/app/installations/${installationId}`, {
        headers: {
            Authorization: `Bearer ${appJwt}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        throw new Error(`GitHub installation lookup failed (${res.status})`);
    }
    return res.json();
}

export async function exchangeOAuthCode(code) {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
        throw new Error('GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is not configured');
    }
    const res = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            code,
        }),
    });
    if (!res.ok) {
        throw new Error(`GitHub OAuth code exchange failed (${res.status})`);
    }
    const data = await res.json();
    if (!data.access_token) {
        throw new Error(data.error_description || data.error || 'Missing GitHub OAuth access token');
    }
    return data.access_token;
}

export async function fetchAuthenticatedGitHubUser(userAccessToken) {
    const res = await fetch(`${GITHUB_API}/user`, {
        headers: {
            Authorization: `Bearer ${userAccessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        throw new Error(`Failed to fetch authenticated GitHub user (${res.status})`);
    }
    return res.json();
}

export async function fetchUserInstallations(userAccessToken) {
    const res = await fetch(`${GITHUB_API}/user/installations?per_page=100`, {
        headers: {
            Authorization: `Bearer ${userAccessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        throw new Error(`Failed to verify user GitHub installations (${res.status})`);
    }
    const data = await res.json();
    return data.installations ?? [];
}

export async function verifyUserCanAdministerInstallation(userAccessToken, installation) {
    const accountType = String(installation?.account?.type || '');
    const accountLogin = String(installation?.account?.login || '');
    if (accountType !== 'Organization') {
        return true;
    }
    if (!accountLogin) {
        return false;
    }
    const res = await fetch(`${GITHUB_API}/user/memberships/orgs/${encodeURIComponent(accountLogin)}`, {
        headers: {
            Authorization: `Bearer ${userAccessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        return false;
    }
    const membership = await res.json();
    return membership?.state === 'active' && membership?.role === 'admin';
}

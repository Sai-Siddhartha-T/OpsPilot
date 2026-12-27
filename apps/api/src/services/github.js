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

export async function getBranchSha(installationId, owner, repo, branch = 'main') {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        const isEmpty = res.status === 409 && /empty/i.test(body);
        const err = new Error(
            isEmpty
                ? `Git repository ${owner}/${repo} is empty (no '${branch}' branch yet).`
                : `Failed to resolve branch '${branch}' on ${owner}/${repo} (${res.status}): ${body.slice(0, 180)}`
        );
        err.statusCode = res.status;
        err.code = isEmpty ? 'GITHUB_REPO_EMPTY' : 'GITHUB_API_ERROR';
        throw err;
    }
    const data = await res.json();
    return data?.object?.sha;
}

export async function createGitBranch(installationId, owner, repo, branchName, baseSha) {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
            ref: `refs/heads/${branchName}`,
            sha: baseSha,
        }),
    });
    if (res.status === 422) {
        return { created: false, ref: `refs/heads/${branchName}`, alreadyExists: true };
    }
    if (!res.ok) {
        if (res.status === 403) tokenCache.delete(installationId);
        const body = await res.text().catch(() => '');
        const err = new Error(
            res.status === 403
                ? `GitHub App lacks 'Contents: Read and write' permission to create branch '${branchName}' on ${owner}/${repo}. Update the GitHub App permissions and accept the update on your installation.`
                : `Failed to create branch '${branchName}' (${res.status}): ${body.slice(0, 180)}`
        );
        err.statusCode = res.status;
        err.code = res.status === 403 ? 'GITHUB_PERMISSION_DENIED' : 'GITHUB_API_ERROR';
        throw err;
    }
    const data = await res.json();
    return { created: true, ref: data.ref, sha: data?.object?.sha || baseSha };
}

export async function upsertRepoFile(installationId, owner, repo, { filePath, content, message, branch }) {
    const token = await getInstallationToken(installationId);
    const encodedPath = String(filePath)
        .replace(/\\/g, '/')
        .split('/')
        .map(encodeURIComponent)
        .join('/');
    const url = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    let existingSha = null;
    const getRes = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });
    if (getRes.ok) {
        const existing = await getRes.json();
        existingSha = existing?.sha || null;
    }

    const putRes = await fetch(url, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
            message,
            content: Buffer.from(String(content ?? ''), 'utf8').toString('base64'),
            branch,
            ...(existingSha ? { sha: existingSha } : {}),
        }),
    });
    if (!putRes.ok) {
        if (putRes.status === 403) tokenCache.delete(installationId);
        const body = await putRes.text().catch(() => '');
        const err = new Error(
            putRes.status === 403
                ? `GitHub App lacks 'Contents: Read and write' permission to commit '${filePath}' on ${owner}/${repo}. Update the GitHub App permissions and accept the update on your installation.`
                : `Failed to commit '${filePath}' on '${branch}' (${putRes.status}): ${body.slice(0, 180)}`
        );
        err.statusCode = putRes.status;
        err.code = putRes.status === 403 ? 'GITHUB_PERMISSION_DENIED' : 'GITHUB_API_ERROR';
        throw err;
    }
    const data = await putRes.json();
    return {
        path: data?.content?.path || filePath,
        commitSha: data?.commit?.sha || null,
        htmlUrl: data?.content?.html_url || null,
    };
}

export async function createGitHubPullRequest(installationId, owner, repo, { title, body, head, base = 'main', draft = true }) {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
            title: String(title || 'OpsPilot Autonomous PR').slice(0, 180),
            body: String(body || '').slice(0, 60000),
            head,
            base,
            draft: Boolean(draft),
        }),
    });
    if (!res.ok) {
        if (res.status === 403) tokenCache.delete(installationId);
        const errBody = await res.text().catch(() => '');
        const err = new Error(
            res.status === 403
                ? `GitHub App lacks 'Pull requests: Read and write' permission on ${owner}/${repo}. Update the GitHub App permissions and accept the update on your installation.`
                : `Failed to open GitHub PR (${res.status}): ${errBody.slice(0, 220)}`
        );
        err.statusCode = res.status;
        err.code = res.status === 403 ? 'GITHUB_PERMISSION_DENIED' : 'GITHUB_API_ERROR';
        throw err;
    }
    const data = await res.json();
    return {
        number: data.number,
        htmlUrl: data.html_url,
        state: data.state,
        draft: Boolean(data.draft),
        headSha: data?.head?.sha || null,
    };
}

export async function createGitHubIssueComment(installationId, owner, repo, issueNumber, body) {
    const token = await getInstallationToken(installationId);
    const res = await fetch(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${Number(issueNumber)}/comments`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ body: String(body || '').slice(0, 4000) }),
    });
    if (!res.ok) {
        if (res.status === 403) tokenCache.delete(installationId);
        const errBody = await res.text().catch(() => '');
        const err = new Error(
            res.status === 403
                ? `GitHub App lacks 'Issues: Read and write' permission on ${owner}/${repo}.`
                : `Failed to post GitHub issue comment (${res.status}): ${errBody.slice(0, 180)}`
        );
        err.statusCode = res.status;
        err.code = res.status === 403 ? 'GITHUB_PERMISSION_DENIED' : 'GITHUB_API_ERROR';
        throw err;
    }
    const data = await res.json();
    return { id: data.id, htmlUrl: data.html_url, issueNumber: Number(issueNumber) };
}

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { runInSandbox } from './sandbox.js';

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set(['node_modules', '.git', '.venv', 'dist', 'build', '__pycache__']);
const SENSITIVE_FILE_PATTERNS = [
  /(^|\/)\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /(^|\/)id_rsa$/i,
  /(^|\/)id_ed25519$/i,
];
const MAX_READ_BYTES = 200_000;
const MAX_LIST_FILES = 300;
const MAX_SEARCH_HITS = 50;

export function isSensitivePath(relativePath = '') {
  const normalized = String(relativePath).replace(/\\/g, '/');
  return SENSITIVE_FILE_PATTERNS.some((rx) => rx.test(normalized));
}

export const ALLOWED_TOOL_NAMES = [
  'list_files',
  'read_file',
  'search_code',
  'create_file',
  'edit_file',
  'run_tests',
  'run_build',
  'inspect_errors',
  'git_status',
  'create_branch',
  'create_commit',
  'create_pull_request',
];

/**
 * Strictly confines any relative path inside workspaceDir.
 * Blocks absolute paths, ../ traversal, and symlink escapes.
 */
export function resolveSafePath(workspaceDir, relativePath = '.') {
  if (typeof relativePath !== 'string') {
    throw new Error('Path must be a string');
  }
  if (relativePath.includes('\0')) {
    throw new Error('Null bytes are not allowed in paths');
  }
  if (path.isAbsolute(relativePath)) {
    throw new Error('Absolute paths are not allowed');
  }
  let decoded = relativePath;
  try {
    decoded = decodeURIComponent(relativePath);
  } catch {
    // keep raw string if not valid percent-encoding
  }
  if (path.isAbsolute(decoded) || decoded.split(/[\\/]/).includes('..')) {
    throw new Error(`Path traversal blocked: ${relativePath}`);
  }
  const base = path.resolve(workspaceDir);
  const resolved = path.resolve(base, relativePath);
  const rel = path.relative(base, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path traversal blocked: ${relativePath}`);
  }
  if (relativePath !== '.' && isSensitivePath(rel)) {
    throw new Error(`Access to sensitive file blocked: ${relativePath}`);
  }
  return resolved;
}

/**
 * Canonical filesystem-aware path resolver.
 * Resolves symlinks via fs.realpath() on the workspace root and nearest existing target/ancestor,
 * blocking symlink escapes and sensitive-file symlink targets.
 */
export async function resolveSafePathReal(workspaceDir, relativePath = '.') {
  const lexical = resolveSafePath(workspaceDir, relativePath);
  const realBase = await fs.realpath(path.resolve(workspaceDir));

  let probe = lexical;
  const missingSegments = [];
  while (true) {
    try {
      const realProbe = await fs.realpath(probe);
      const rel = path.relative(realBase, realProbe);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Symlink escape blocked: ${relativePath}`);
      }
      const finalRel = path.join(rel, ...missingSegments.reverse()).replace(/\\/g, '/');
      if (relativePath !== '.' && isSensitivePath(finalRel)) {
        throw new Error(`Access to sensitive target blocked: ${relativePath}`);
      }
      return missingSegments.length > 0 ? path.join(realProbe, ...missingSegments) : realProbe;
    } catch (err) {
      if (err?.code === 'ENOENT') {
        const parent = path.dirname(probe);
        if (parent === probe) throw new Error(`Path escapes workspace: ${relativePath}`);
        missingSegments.push(path.basename(probe));
        probe = parent;
        continue;
      }
      throw err;
    }
  }
}

async function listFilesRecursive(dir, base, out = []) {
  if (out.length >= MAX_LIST_FILES) return out;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (out.length >= MAX_LIST_FILES) break;
    if (IGNORED_DIRS.has(ent.name)) continue;
    // Skip symlinks during recursive listing to avoid traversal outside workspace
    if (ent.isSymbolicLink()) continue;
    const full = path.join(dir, ent.name);
    const rel = path.relative(base, full).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      await listFilesRecursive(full, base, out);
    } else {
      out.push(rel);
    }
  }
  return out;
}

async function runGit(workspaceDir, args) {
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd: workspaceDir,
    timeout: 15_000,
    env: {
      PATH: process.env.PATH || '',
      GIT_AUTHOR_NAME: 'OpsPilot Developer Agent',
      GIT_AUTHOR_EMAIL: 'agent@opspilot.local',
      GIT_COMMITTER_NAME: 'OpsPilot Developer Agent',
      GIT_COMMITTER_EMAIL: 'agent@opspilot.local',
    },
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

export function extractErrorsFromLogs(text = '') {
  const lines = String(text).split(/\r?\n/);
  return lines
    .filter((line) => /\b(error|err|fail|failed|exception|traceback|syntaxerror|referenceerror|typeerror)\b/i.test(line))
    .slice(0, 40);
}

/**
 * Executes a single authorized, audited repository tool against workspaceDir.
 * Consequential external write (`create_pull_request`) NEVER calls GitHub directly;
 * it returns `{ requiresApproval: true }` so apps/api routes it through HITL.
 */
export async function executeRepoTool(workspaceDir, toolName, args = {}) {
  if (!ALLOWED_TOOL_NAMES.includes(toolName)) {
    throw new Error(`Unauthorized or unknown tool: ${toolName}`);
  }

  switch (toolName) {
    case 'list_files': {
      const target = await resolveSafePathReal(workspaceDir, args.subDir || '.');
      const realBase = await fs.realpath(path.resolve(workspaceDir));
      const files = await listFilesRecursive(target, realBase);
      return { files, truncated: files.length >= MAX_LIST_FILES };
    }

    case 'read_file': {
      const filePath = await resolveSafePathReal(workspaceDir, args.filePath);
      const stat = await fs.stat(filePath);
      if (stat.size > MAX_READ_BYTES) {
        throw new Error(`File exceeds max read limit (${MAX_READ_BYTES} bytes)`);
      }
      const content = await fs.readFile(filePath, 'utf8');
      return { filePath: args.filePath, bytes: stat.size, content };
    }

    case 'search_code': {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('search_code requires a non-empty query');
      const base = path.resolve(workspaceDir);
      const files = await listFilesRecursive(base, base);
      const hits = [];
      for (const rel of files) {
        if (hits.length >= MAX_SEARCH_HITS) break;
        const full = path.join(base, rel);
        try {
          const stat = await fs.stat(full);
          if (stat.size > MAX_READ_BYTES) continue;
          const content = await fs.readFile(full, 'utf8');
          const lines = content.split(/\r?\n/);
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i].toLowerCase().includes(query.toLowerCase())) {
              hits.push({ file: rel, line: i + 1, snippet: lines[i].trim().slice(0, 200) });
              if (hits.length >= MAX_SEARCH_HITS) break;
            }
          }
        } catch {
          // skip unreadable binary files
        }
      }
      return { query, hits, totalHits: hits.length };
    }

    case 'create_file': {
      const filePath = await resolveSafePathReal(workspaceDir, args.filePath);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, String(args.content ?? ''), { encoding: 'utf8', flag: 'wx' });
      return { created: true, filePath: args.filePath };
    }

    case 'edit_file': {
      const filePath = await resolveSafePathReal(workspaceDir, args.filePath);
      const existing = await fs.readFile(filePath, 'utf8');
      if (typeof args.target === 'string' && args.target.length > 0) {
        if (!existing.includes(args.target)) {
          throw new Error(`Target snippet not found in ${args.filePath}`);
        }
        const updated = existing.replace(args.target, String(args.replacement ?? ''));
        await fs.writeFile(filePath, updated, 'utf8');
        return { edited: true, filePath: args.filePath, mode: 'replace' };
      }
      await fs.writeFile(filePath, String(args.content ?? ''), 'utf8');
      return { edited: true, filePath: args.filePath, mode: 'overwrite' };
    }

    case 'run_tests': {
      const command = String(args.command || 'npm test');
      return runInSandbox({ workspaceDir, command, image: args.image || 'node:22-alpine' });
    }

    case 'run_build': {
      const command = String(args.command || 'npm run build');
      return runInSandbox({ workspaceDir, command, image: args.image || 'node:22-alpine' });
    }

    case 'inspect_errors': {
      const findings = extractErrorsFromLogs(args.logs || '');
      return { count: findings.length, findings };
    }

    case 'git_status': {
      const { stdout } = await runGit(workspaceDir, ['status', '--short', '--branch']);
      return { status: stdout };
    }

    case 'create_branch': {
      const branch = String(args.branchName || '').trim();
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{1,79}$/.test(branch) || branch.includes('..') || branch.endsWith('.') || branch.includes('//') || branch.includes('@{')) {
        throw new Error(`Invalid branch name: ${branch}`);
      }
      const current = await runGit(workspaceDir, ['rev-parse', 'HEAD']);
      if (args.baseCommit && current.stdout !== String(args.baseCommit)) {
        throw new Error('Repository HEAD changed since the expected base commit was captured');
      }
      const refs = await runGit(workspaceDir, ['branch', '--format=%(refname:short)']);
      if (refs.stdout.split(/\r?\n/).some((ref) => ref.trim() === branch)) {
        throw new Error(`Branch already exists: ${branch}`);
      }
      await runGit(workspaceDir, ['switch', '--create', branch, current.stdout]);
      return { branch, baseCommit: current.stdout };
    }

    case 'create_commit': {
      const message = String(args.message || '').trim();
      if (!message) throw new Error('Commit message is required');
      // Stage only explicit non-sensitive files when provided; otherwise exclude sensitive paths
      const explicitFiles = Array.isArray(args.files) ? args.files.filter((f) => typeof f === 'string') : [];
      if (explicitFiles.length === 0) {
        throw new Error('Commit requires an explicit list of session-owned files');
      }
      const safeFiles = [];
      for (const f of [...new Set(explicitFiles)]) {
        await resolveSafePathReal(workspaceDir, f);
        if (isSensitivePath(f)) throw new Error(`Sensitive file cannot be committed: ${f}`);
        safeFiles.push(f);
      }
      await runGit(workspaceDir, ['add', '--', ...safeFiles]);
      const { stdout } = await runGit(workspaceDir, ['commit', '--only', '-m', message, '--', ...safeFiles]);
      const head = await runGit(workspaceDir, ['rev-parse', 'HEAD']);
      return { committed: true, message, commitSha: head.stdout, output: stdout };
    }

    case 'create_pull_request': {
      return {
        requiresApproval: true,
        actionType: 'github.create_pr',
        riskLevel: 'high_risk',
        payload: {
          repoFullName: args.repoFullName || null,
          title: String(args.title || 'AI-generated changes').slice(0, 180),
          body: String(args.body || '').slice(0, 4000),
          headBranch: args.headBranch || null,
          baseBranch: args.baseBranch || 'main',
        },
      };
    }

    default:
      throw new Error(`Unhandled tool: ${toolName}`);
  }
}

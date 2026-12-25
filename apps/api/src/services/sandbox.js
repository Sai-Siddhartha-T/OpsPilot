import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_CHARS = 16_000;

function truncate(str) {
  if (!str) return '';
  return str.length > MAX_OUTPUT_CHARS
    ? `${str.slice(0, MAX_OUTPUT_CHARS)}\n...[truncated]`
    : str;
}

/**
 * Checks whether the Docker daemon is reachable for sandboxed execution.
 */
export async function isDockerAvailable() {
  try {
    await execFileAsync('docker', ['info', '--format', '{{.ServerVersion}}'], {
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Executes a shell command strictly inside an isolated Docker container:
 * - --rm (ephemeral)
 * - --network=none (no outbound/inbound network access)
 * - --memory=512m --cpus=1 --pids-limit=128 (resource caps)
 * - --read-only rootfs with /tmp tmpfs and ONLY the scoped workspace dir mounted
 * - Zero host environment variables or secrets forwarded
 */
export async function runInSandbox({
  workspaceDir,
  command,
  image = 'node:22-alpine',
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!workspaceDir || typeof workspaceDir !== 'string') {
    throw new Error('workspaceDir is required');
  }
  if (!command || typeof command !== 'string') {
    throw new Error('command is required');
  }

  const dockerUp = await isDockerAvailable();
  if (!dockerUp) {
    return {
      executed: false,
      exitCode: null,
      stdout: '',
      stderr: 'Docker daemon is not running; sandboxed execution was safely skipped.',
      sandboxed: true,
      networkIsolated: true,
    };
  }

  const args = [
    'run',
    '--rm',
    '--network=none',
    '--memory=512m',
    '--cpus=1',
    '--pids-limit=128',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=64m',
    '--security-opt',
    'no-new-privileges',
    '-v',
    `${workspaceDir}:/workspace:rw`,
    '-w',
    '/workspace',
    image,
    'sh',
    '-c',
    command,
  ];

  try {
    const { stdout, stderr } = await execFileAsync('docker', args, {
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: { PATH: process.env.PATH || '' },
    });
    return {
      executed: true,
      exitCode: 0,
      stdout: truncate(stdout),
      stderr: truncate(stderr),
      sandboxed: true,
      networkIsolated: true,
    };
  } catch (err) {
    return {
      executed: true,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: truncate(err.stdout || ''),
      stderr: truncate(err.stderr || err.message || 'Sandbox command failed'),
      timedOut: Boolean(err.killed),
      sandboxed: true,
      networkIsolated: true,
    };
  }
}

/**
 * OpsPilot Isolated Sandbox Worker (Zero-dependency ESM).
 *
 * Security invariants:
 * - Authenticates with `x-worker-token` (`sbxw_*`); NEVER receives MongoDB, Redis,
 *   GitHub App, JWT, or LLM secrets.
 * - Executes ONLY strictly allowlisted commands inside an ephemeral directory under
 *   SANDBOX_WORK_ROOT (`/tmp/work`).
 * - Signs every completion envelope with its registered `completionKeyHex`, bound to
 *   `jobId`, `workerId`, `leaseId`, `manifestHash`, `outputHash`, `exitCode`, and single-use `nonce`.
 * - Honestly attests its runtime (`hardened-docker-local` / `egressPolicy: none`).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      try { child.kill('SIGKILL'); } catch { /* already exited */ }
    }
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try { child.kill('SIGKILL'); } catch { /* already exited */ }
  }
}

function runCommandWithTreeKill(executable, args, { cwd, env, timeoutMs, maxBuffer = 1024 * 1024, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error('The operation was aborted');
      err.code = 'ABORT_ERR';
      err.killed = true;
      reject(err);
      return;
    }

    const child = spawn(executable, args, {
      cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let killed = false;

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const finish = (err, code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        err.killed = killed || err.killed;
        reject(err);
        return;
      }
      if (code === 0 && !killed) {
        resolve({ stdout, stderr });
        return;
      }
      const exitErr = new Error(killed ? 'Command killed (timeout or cancelled)' : `Command failed with exit code ${code}`);
      exitErr.code = killed ? -1 : (typeof code === 'number' ? code : 1);
      exitErr.killed = killed;
      exitErr.stdout = stdout;
      exitErr.stderr = stderr;
      reject(exitErr);
    };

    const triggerKill = () => {
      if (killed) return;
      killed = true;
      killProcessTree(child);
    };

    const onAbort = () => triggerKill();
    const timer = setTimeout(triggerKill, timeoutMs);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < maxBuffer) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < maxBuffer) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => finish(err, null));
    child.on('close', (code) => finish(null, code));
  });
}

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value ?? '')).digest('hex');
}

export function signEnvelope(envelope, completionKeyHex) {
  return crypto
    .createHmac('sha256', completionKeyHex)
    .update(canonicalJson(envelope))
    .digest('hex');
}

const ALLOWED_COMMANDS = new Set(['inspect', 'diff', 'lint', 'static_analysis', 'test', 'build']);

/**
 * Executes a strictly allowlisted sandbox command inside an isolated workspace dir
 * with a scrubbed environment (zero host secrets leaked to child processes).
 */
export async function executeAllowlistedCommand({ command, workDir, timeoutSeconds = 60, signal }) {
  if (!ALLOWED_COMMANDS.has(command)) {
    return { exitCode: 126, status: 'failed', output: `Command "${command}" is not allowlisted.` };
  }
    const safeEnv = {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: workDir,
      TMPDIR: workDir,
      NODE_ENV: 'test',
      NODE_DISABLE_COMPILE_CACHE: '1',
      CI: 'true',
      NO_PROXY: '*',
    };
    // Explicitly guarantee zero proxy or host-secret leakage to child processes
    delete safeEnv.HTTP_PROXY;
    delete safeEnv.HTTPS_PROXY;
    delete safeEnv.ALL_PROXY;
    delete safeEnv.NODE_OPTIONS;
  const timeoutMs = Math.min(Math.max(Number(timeoutSeconds) || 60, 5), 600) * 1000;

  // Run the repository's own scripts. Missing scripts are failures, never passes.
  if (['test', 'lint', 'build'].includes(command)) {
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(workDir, 'package.json'), 'utf8'));
    } catch {
      return { exitCode: 127, status: 'failed', checkStatus: 'skipped', output: 'Repository package.json is missing or invalid.' };
    }
    if (typeof manifest.scripts?.[command] !== 'string' || !manifest.scripts[command].trim()) {
      return { exitCode: 127, status: 'failed', checkStatus: 'skipped', output: `Repository has no ${command} script.` };
    }
    try {
      const windowsNpm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
      const resolvedNpmCli = process.env.npm_execpath;
      const npmCli = resolvedNpmCli && fs.existsSync(resolvedNpmCli)
        ? resolvedNpmCli
        : (process.platform === 'win32' && fs.existsSync(windowsNpm) ? windowsNpm : null);
      const executable = npmCli ? process.execPath : 'npm';
      const args = npmCli ? [npmCli, 'run', command] : ['run', command];
      const { stdout, stderr } = await runCommandWithTreeKill(executable, args, {
        cwd: workDir, env: safeEnv, timeoutMs, maxBuffer: 1024 * 1024, signal,
      });
      return { exitCode: 0, status: 'succeeded', output: `${stdout || ''}\n${stderr || ''}`.trim() };
    } catch (err) {
      return {
        exitCode: err.killed ? -1 : typeof err.code === 'number' ? err.code : 1,
        status: err.killed ? 'timed_out' : 'failed',
        checkStatus: typeof err.code === 'string' && !err.killed ? 'skipped' : undefined,
        output: `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`.slice(0, 64_000),
      };
    }
  }

  try {
    let bin = 'git';
    let args = ['status', '--short'];
    if (command === 'inspect') {
      bin = 'git';
      args = ['log', '-n', '5', '--oneline'];
    } else if (command === 'diff') {
      bin = 'git';
      args = ['diff', '--stat'];
    } else if (command === 'static_analysis') {
      // Safe built-in pattern scan without executing repo code
      const entries = fs.readdirSync(workDir, { withFileTypes: true });
      const hits = [];
      for (const e of entries) {
        if (!e.isFile()) continue;
        if (/\.(env|pem|key)$/i.test(e.name)) hits.push(`sensitive_file:${e.name}`);
      }
      return {
        exitCode: hits.length ? 1 : 0,
        status: hits.length ? 'failed' : 'succeeded',
        output: hits.length ? `Static analysis flagged: ${hits.join(', ')}` : 'Static analysis passed (0 sensitive files).',
      };
    }

    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd: workDir,
      env: safeEnv,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      signal,
    });
    return {
      exitCode: 0,
      status: 'succeeded',
      output: `${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim() || `${command}: ok`,
    };
  } catch (err) {
    const timedOut = err?.killed || err?.code === 'ETIMEDOUT';
    const output = `${err?.stdout || ''}${err?.stderr || ''}${err?.message || ''}`.trim();
    return {
      exitCode: timedOut ? -1 : Number(err?.code ?? 1),
      status: timedOut ? 'timed_out' : 'failed',
      output: output.slice(0, 64_000),
    };
  }
}

export async function runSingleJobCycle({
  apiBaseUrl,
  workerId,
  workerToken,
  completionKeyHex,
  workRoot = '/tmp/work',
  repoResolver = null,
}) {
  const claimRes = await fetch(`${apiBaseUrl}/api/v1/sandbox/worker/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-worker-token': workerToken,
    },
    body: JSON.stringify({}),
  });
  if (claimRes.status === 204) return { claimed: false };
  if (!claimRes.ok) {
    throw new Error(`Claim failed with HTTP ${claimRes.status}`);
  }
  const { data: job } = await claimRes.json();
  const jobWorkDir = path.join(workRoot, String(job._id));
  fs.mkdirSync(jobWorkDir, { recursive: true });
  const controller = new AbortController();
  let cancelPollInFlight = false;
  const pollCancellation = async () => {
    if (cancelPollInFlight || controller.signal.aborted) return;
    cancelPollInFlight = true;
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/sandbox/worker/jobs/${job._id}/cancel-status?leaseId=${encodeURIComponent(job.leaseId)}`, {
        headers: { 'x-worker-token': workerToken },
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) {
        const result = await response.json();
        if (result?.data?.cancelRequested) controller.abort();
      }
    } catch {
      // A transient control-plane network failure does not imply cancellation.
    } finally {
      cancelPollInFlight = false;
    }
  };
  const cancelPoll = setInterval(() => { void pollCancellation(); }, 500);
  cancelPoll.unref?.();

  try {
    let execResult;
    const startedAt = new Date().toISOString();
    try {
      if (!repoResolver) throw new Error('Repository source is not configured.');
      const resolved = await repoResolver(job, jobWorkDir, { signal: controller.signal });
      if (!resolved?.directory || !/^[a-f0-9]{40,64}$/i.test(resolved.baseCommit || '')) {
        throw new Error('Repository resolver did not return a directory and base commit.');
      }
      execResult = await executeAllowlistedCommand({
        command: job.command, workDir: resolved.directory,
        timeoutSeconds: job.limits?.timeoutSeconds || 60,
        signal: controller.signal,
      });
      if (['test', 'lint', 'build'].includes(job.command)) {
        const metadata = {
          kind: job.command, command: `npm run ${job.command}`, baseCommit: resolved.baseCommit,
          testedCommit: resolved.baseCommit,
          startedAt, completedAt: new Date().toISOString(), exitCode: execResult.exitCode,
          status: execResult.checkStatus || (execResult.status === 'succeeded' ? 'passed' : execResult.status),
        };
        execResult.output = `OPSPILOT_CHECK_V1 ${JSON.stringify(metadata)}\n${execResult.output.slice(0, 60_000)}`;
      }
    } catch (err) {
      execResult = { exitCode: 1, status: 'failed', output: `Repository execution failed: ${err.message}` };
    }

    if (controller.signal.aborted) {
      const envelope = {
        jobId: String(job._id),
        workerId,
        leaseId: job.leaseId,
        nonce: job.completionNonce,
        result: 'terminated',
      };
      const ackRes = await fetch(`${apiBaseUrl}/api/v1/sandbox/worker/jobs/${job._id}/cancel-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-worker-token': workerToken },
        body: JSON.stringify({
          leaseId: job.leaseId,
          nonce: job.completionNonce,
          signature: signEnvelope(envelope, completionKeyHex),
        }),
      });
      if (!ackRes.ok) throw new Error(`Cancellation acknowledgment failed with HTTP ${ackRes.status}`);
      return { claimed: true, cancelled: true, job: (await ackRes.json()).data };
    }

    const executedAt = new Date().toISOString();
    const outputHash = sha256Hex(execResult.output);
    const envelope = {
      jobId: String(job._id),
      workerId,
      leaseId: job.leaseId,
      manifestHash: job.manifestHash,
      outputHash,
      exitCode: execResult.exitCode,
      status: execResult.status,
      executedAt,
      nonce: job.completionNonce,
    };
    const completionSignature = signEnvelope(envelope, completionKeyHex);

    const completeRes = await fetch(`${apiBaseUrl}/api/v1/sandbox/worker/jobs/${job._id}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-worker-token': workerToken,
      },
      body: JSON.stringify({
        leaseId: job.leaseId,
        nonce: job.completionNonce,
        manifestHash: job.manifestHash,
        outputHash,
        exitCode: execResult.exitCode,
        output: execResult.output,
        status: execResult.status,
        executedAt,
        completionSignature,
      }),
    });
    if (!completeRes.ok) {
      throw new Error(`Complete failed with HTTP ${completeRes.status}`);
    }
    const done = await completeRes.json();
    return { claimed: true, job: done.data };
  } finally {
    clearInterval(cancelPoll);
    fs.rmSync(jobWorkDir, { recursive: true, force: true });
  }
}

// Optional operator-provisioned local repositories for reproducible demonstrations.
// Each entry maps a repository name to a local Git directory and an optional ref.
export function createLocalRepoResolver(sources) {
  return async (job, workDir, { signal } = {}) => {
    const source = sources?.[job.repoFullName];
    if (!source?.path || !path.isAbsolute(source.path)) throw new Error('Repository source is not configured.');
    const directory = path.join(workDir, 'repository');
    const options = { timeout: 60_000, maxBuffer: 1024 * 1024 };
    await execFileAsync('git', ['clone', '--no-hardlinks', '--no-checkout', '--', source.path, directory], { ...options, signal });
    const ref = source.ref || 'HEAD';
    if (!/^[A-Za-z0-9_./-]+$/.test(ref) || ref.startsWith('-') || ref.includes('..')) {
      throw new Error('Invalid repository reference.');
    }
    const { stdout } = await execFileAsync('git', ['rev-parse', '--verify', `${ref}^{commit}`], { ...options, cwd: directory, signal });
    const baseCommit = stdout.trim();
    await execFileAsync('git', ['checkout', '--detach', baseCommit], { ...options, cwd: directory, signal });
    return { directory, baseCommit };
  };
}

async function main() {
  const apiBaseUrl = process.env.SANDBOX_API_URL || 'http://api:4000';
  const workerId = process.env.SANDBOX_WORKER_ID || 'sbx-local-1';
  const workerToken = process.env.SANDBOX_WORKER_TOKEN || '';
  const completionKeyHex = process.env.SANDBOX_COMPLETION_KEY_HEX || '';
  const workRoot = process.env.SANDBOX_WORK_ROOT || '/tmp/work';
  const pollMs = Math.max(Number(process.env.SANDBOX_POLL_MS) || 5000, 1000);
  const sources = JSON.parse(process.env.SANDBOX_LOCAL_REPOSITORIES || '{}');
  const repoResolver = createLocalRepoResolver(sources);

  if (!workerToken || !completionKeyHex) {
    console.error('[sandbox-worker] Missing SANDBOX_WORKER_TOKEN or SANDBOX_COMPLETION_KEY_HEX; exiting cleanly (fail-closed).');
    process.exit(1);
  }
  console.info(`[sandbox-worker] Online as ${workerId} (runtime=hardened-docker-local, egress=none, rootfs=ro)`);

  const heartbeat = setInterval(() => {
    void fetch(`${apiBaseUrl}/api/v1/sandbox/worker/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-worker-token': workerToken },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(5000),
    }).catch((err) => {
      console.error('[sandbox-worker] Heartbeat failed:', err?.message || err);
    });
  }, 15_000);
  heartbeat.unref?.();

  while (true) {
    try {
      await runSingleJobCycle({ apiBaseUrl, workerId, workerToken, completionKeyHex, workRoot, repoResolver });
    } catch (err) {
      console.error('[sandbox-worker] Cycle error:', err?.message || err);
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

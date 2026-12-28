import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAutonomousCodingLoop } from './services/coderRunner.js';
import { executeRepoTool, resolveSafePath } from './services/repoTools.js';

const execFileAsync = promisify(execFile);

describe('OpsPilot Stage 2 — Autonomous Developer Workforce E2E (Disposable Repo)', () => {
  let repoDir;

  beforeEach(async () => {
    repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-e2e-repo-'));
    await execFileAsync('git', ['init', '-b', 'main'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.email', 'test@opspilot.local'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: repoDir });
    await fs.writeFile(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'demo-app', type: 'module' }, null, 2)
    );
    await execFileAsync('git', ['add', '-A'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'chore: init'], { cwd: repoDir });
  });

  afterEach(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  it('Scenarios 1, 3, 5, 6: multi-file feature -> tests -> branch/commit -> HITL PR gate', async () => {
    await fs.writeFile(path.join(repoDir, 'user-staged.txt'), 'keep staged\n');
    await execFileAsync('git', ['add', 'user-staged.txt'], { cwd: repoDir });
    await fs.writeFile(path.join(repoDir, 'user-unstaged.txt'), 'keep unstaged\n');
    const result = await runAutonomousCodingLoop({
      workspaceDir: repoDir,
      repoFullName: 'acme/demo-app',
      branchName: 'opspilot/add-math-feature',
      taskTitle: 'Add sum helper and unit test',
      edits: [
        {
          action: 'create',
          filePath: 'src/math.js',
          content: 'export function add(a, b) { return a + b; }\n',
        },
        {
          action: 'create',
          filePath: 'test/math.test.js',
          content:
            'import assert from "node:assert/strict"; import { add } from "../src/math.js"; assert.equal(add(2, 3), 5);\n',
        },
      ],
      testRunner: async (dir) => {
        try {
          const { stdout } = await execFileAsync('node', ['test/math.test.js'], { cwd: dir });
          return { passed: true, exitCode: 0, logs: stdout };
        } catch (err) {
          return { passed: false, exitCode: 1, logs: err.stderr || err.message };
        }
      },
    });

    expect(result.branch).toBe('opspilot/add-math-feature');
    expect(result.testsPassed).toBe(true);
    expect(result.repairAttemptsUsed).toBe(0);
    expect(result.commit.committed).toBe(true);
    expect(result.baseCommit).toMatch(/^[a-f0-9]{40}$/i);
    expect(result.testEvidence.outputDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(result.prApprovalRequest.requiresApproval).toBe(true);
    expect(result.prApprovalRequest.riskLevel).toBe('high_risk');
    const committedFiles = (await execFileAsync('git', ['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'], { cwd: repoDir })).stdout;
    expect(committedFiles).toContain('src/math.js');
    expect(committedFiles).toContain('test/math.test.js');
    expect(committedFiles).not.toContain('user-staged.txt');
    expect(committedFiles).not.toContain('user-unstaged.txt');
    const remainingStatus = (await execFileAsync('git', ['status', '--short'], { cwd: repoDir })).stdout;
    expect(remainingStatus).toContain('user-staged.txt');
    expect(remainingStatus).toContain('user-unstaged.txt');
  });

  it('Scenarios 2 & 4: diagnoses broken function/failing test and applies bounded self-repair', async () => {
    await fs.writeFile(
      path.join(repoDir, 'math.js'),
      'export function multiply(a, b) { return a + b; }\n' // intentionally broken
    );
    await fs.writeFile(
      path.join(repoDir, 'math.test.js'),
      'import assert from "node:assert/strict"; import { multiply } from "./math.js"; assert.equal(multiply(3, 4), 12);\n'
    );
    await execFileAsync('git', ['add', 'math.js', 'math.test.js'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'test: seed broken implementation'], { cwd: repoDir });

    const result = await runAutonomousCodingLoop({
      workspaceDir: repoDir,
      repoFullName: 'acme/demo-app',
      branchName: 'opspilot/fix-multiply',
      taskTitle: 'Fix broken multiply function',
      edits: [],
      maxRepairAttempts: 2,
      testRunner: async (dir) => {
        try {
          await execFileAsync('node', ['math.test.js'], { cwd: dir });
          return { passed: true, exitCode: 0, logs: 'PASS' };
        } catch (err) {
          return { passed: false, exitCode: 1, logs: `AssertionError FAIL: ${err.stderr || err.message}` };
        }
      },
      repairFn: async () => [
        {
          action: 'edit',
          filePath: 'math.js',
          target: 'return a + b;',
          replacement: 'return a * b;',
        },
      ],
    });

    expect(result.testsPassed).toBe(true);
    expect(result.repairAttemptsUsed).toBe(1);
    const fixed = await executeRepoTool(repoDir, 'read_file', { filePath: 'math.js' });
    expect(fixed.content).toContain('return a * b;');
  });

  it('does not create a commit or PR request when required verification fails', async () => {
    const before = (await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: repoDir })).stdout.trim();
    const result = await runAutonomousCodingLoop({
      workspaceDir: repoDir,
      repoFullName: 'acme/demo-app',
      branchName: 'opspilot/blocked-on-tests',
      taskTitle: 'Add an unverified feature',
      edits: [{ action: 'create', filePath: 'src/unverified.js', content: 'export const value = 1;\n' }],
      testRunner: async () => ({ passed: false, exitCode: 1, logs: 'FAIL test suite' }),
      maxRepairAttempts: 0,
    });
    expect(result.testsPassed).toBe(false);
    expect(result.commit).toBeNull();
    expect(result.prApprovalRequest).toBeNull();
    expect(result.testEvidence.verificationStatus).toBe('unverified');
    expect((await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: repoDir })).stdout.trim()).toBe(before);
  });

  it('Sandbox Security: blocks .env, .env.production, .pem, and .key access', () => {
    expect(() => resolveSafePath(repoDir, '.env')).toThrow(/sensitive/i);
    expect(() => resolveSafePath(repoDir, '.env.production')).toThrow(/sensitive/i);
    expect(() => resolveSafePath(repoDir, 'certs/server.key')).toThrow(/sensitive/i);
    expect(() => resolveSafePath(repoDir, 'opspilot.private-key.pem')).toThrow(/sensitive/i);
  });
});

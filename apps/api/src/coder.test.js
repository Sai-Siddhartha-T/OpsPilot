import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeRepoTool, resolveSafePath } from './services/repoTools.js';

const execFileAsync = promisify(execFile);

describe('OpsPilot Phase 9 — Controlled Repo Tools & Security Boundaries', () => {
  let tmpDir;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-coder-'));
    await execFileAsync('git', ['init'], { cwd: tmpDir });
    await execFileAsync('git', ['config', 'user.email', 'test@opspilot.local'], { cwd: tmpDir });
    await execFileAsync('git', ['config', 'user.name', 'Test'], { cwd: tmpDir });
    await execFileAsync('git', ['commit', '--allow-empty', '-m', 'test: initialize disposable repo'], { cwd: tmpDir });
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('blocks path traversal and absolute path escapes', () => {
    expect(() => resolveSafePath(tmpDir, '../etc/passwd')).toThrow(/traversal/i);
    expect(() => resolveSafePath(tmpDir, '../../.env')).toThrow(/traversal/i);
    expect(() => resolveSafePath(tmpDir, path.resolve(tmpDir, '..'))).toThrow(/Absolute/i);
  });

  it('rejects unknown/unauthorized tool names', async () => {
    await expect(executeRepoTool(tmpDir, 'rm_rf_host', {})).rejects.toThrow(/Unauthorized/i);
  });

  it('creates, reads, searches, edits files and runs git branch/commit safely', async () => {
    await executeRepoTool(tmpDir, 'create_file', {
      filePath: 'src/hello.js',
      content: 'export const greet = () => "hello";\n',
    });

    const list = await executeRepoTool(tmpDir, 'list_files', {});
    expect(list.files).toContain('src/hello.js');

    const read = await executeRepoTool(tmpDir, 'read_file', { filePath: 'src/hello.js' });
    expect(read.content).toContain('hello');

    const search = await executeRepoTool(tmpDir, 'search_code', { query: 'greet' });
    expect(search.totalHits).toBe(1);

    await executeRepoTool(tmpDir, 'edit_file', {
      filePath: 'src/hello.js',
      target: '"hello"',
      replacement: '"hello opspilot"',
    });
    const edited = await executeRepoTool(tmpDir, 'read_file', { filePath: 'src/hello.js' });
    expect(edited.content).toContain('hello opspilot');

    const branch = await executeRepoTool(tmpDir, 'create_branch', {
      branchName: 'opspilot/test-branch',
    });
    expect(branch.branch).toBe('opspilot/test-branch');

    const commit = await executeRepoTool(tmpDir, 'create_commit', {
      message: 'feat: update greeting',
      files: ['src/hello.js'],
    });
    expect(commit.committed).toBe(true);

    const status = await executeRepoTool(tmpDir, 'git_status', {});
    expect(status.status).toContain('opspilot/test-branch');
    await expect(executeRepoTool(tmpDir, 'create_branch', { branchName: 'opspilot/test-branch' }))
      .rejects.toThrow(/already exists/i);
    await expect(executeRepoTool(tmpDir, 'create_commit', { message: 'unsafe implicit stage' }))
      .rejects.toThrow(/explicit list/i);
  });

  it('extracts structured errors and forces HITL approval for PR creation', async () => {
    const inspected = await executeRepoTool(tmpDir, 'inspect_errors', {
      logs: 'ok line\nTypeError: x is not a function\nFAIL src/app.test.js\nall done',
    });
    expect(inspected.count).toBe(2);

    const prReq = await executeRepoTool(tmpDir, 'create_pull_request', {
      repoFullName: 'acme/opspilot',
      title: 'Add rate limiter',
    });
    expect(prReq.requiresApproval).toBe(true);
    expect(prReq.riskLevel).toBe('high_risk');
  });
});

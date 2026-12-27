import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createLocalRepoResolver, executeAllowlistedCommand } from './worker.js';

const exec = promisify(execFile);

test('runs actual repository scripts and records failures', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-check-'));
  try {
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ scripts: {
      test: 'node --test', build: 'node -e "process.exit(7)"',
    } }));
    await fs.writeFile(path.join(dir, 'sample.test.js'), "const test = require('node:test'); test('example', () => {});\n");
    const passed = await executeAllowlistedCommand({ command: 'test', workDir: dir });
    const failed = await executeAllowlistedCommand({ command: 'build', workDir: dir });
    const missing = await executeAllowlistedCommand({ command: 'lint', workDir: dir });
    assert.equal(passed.status, 'succeeded');
    assert.match(passed.output, /example/);
    assert.equal(failed.status, 'failed');
    assert.notEqual(failed.exitCode, 0);
    assert.equal(missing.checkStatus, 'skipped');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('resolves a local repository at an immutable commit', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-repo-'));
  try {
    const source = path.join(root, 'source'), work = path.join(root, 'work');
    await fs.mkdir(source); await fs.mkdir(work);
    await exec('git', ['init'], { cwd: source });
    await fs.writeFile(path.join(source, 'file.txt'), 'first');
    await exec('git', ['add', 'file.txt'], { cwd: source });
    await exec('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'initial'], { cwd: source });
    const expected = (await exec('git', ['rev-parse', 'HEAD'], { cwd: source })).stdout.trim();
    const resolve = createLocalRepoResolver({ 'demo/repo': { path: source } });
    const result = await resolve({ repoFullName: 'demo/repo' }, work);
    assert.equal(result.baseCommit, expected);
    assert.equal((await exec('git', ['rev-parse', 'HEAD'], { cwd: result.directory })).stdout.trim(), expected);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

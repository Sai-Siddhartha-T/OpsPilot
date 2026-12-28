import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeRepoTool } from './services/repoTools.js';

describe('P1 — Autonomous Coding Outside Predefined Demo Fixtures', () => {
  let repoDir;

  beforeAll(() => {
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opspilot-novel-lru-'));
    fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'novel-lru-cache', private: true, type: 'module', scripts: { test: 'node --test' } }, null, 2) + '\n'
    );
    fs.writeFileSync(
      path.join(repoDir, 'src/lru.js'),
      [
        'export class LruCache {',
        '  constructor(max = 2) { this.max = max; this.map = new Map(); }',
        '  get(k) {',
        '    if (!this.map.has(k)) return undefined;',
        '    const v = this.map.get(k);',
        '    this.map.delete(k);',
        '    this.map.set(k, v);',
        '    return v;',
        '  }',
        '  set(k, v) {',
        '    if (this.map.has(k)) this.map.delete(k);',
        '    this.map.set(k, v);',
        '    if (this.map.size > this.max) {',
        '      this.map.delete(this.map.keys().next().value);',
        '    }',
        '  }',
        '}',
        '',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(repoDir, 'src/lru.test.js'),
      [
        "import test from 'node:test';",
        "import assert from 'node:assert/strict';",
        "import { LruCache } from './lru.js';",
        "test('evicts least recently used key', () => {",
        '  const c = new LruCache(2);',
        '  c.set("a", 1); c.set("b", 2); c.get("a"); c.set("c", 3);',
        '  assert.equal(c.get("b"), undefined);',
        '  assert.equal(c.get("a"), 1);',
        '  assert.equal(c.get("c"), 3);',
        '});',
        '',
      ].join('\n')
    );
    execFileSync('git', ['init'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.email', 'bot@opspilot.test'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.name', 'OpsPilot Bot'], { cwd: repoDir });
    execFileSync('git', ['add', '.'], { cwd: repoDir });
    execFileSync('git', ['commit', '-m', 'feat: novel lru cache repo'], { cwd: repoDir });
  });

  afterAll(() => {
    if (repoDir) fs.rmSync(repoDir, { recursive: true, force: true });
  });

  it('executes bounded list -> read -> branch -> edit -> test -> status -> commit on a novel repository', async () => {
    const listed = await executeRepoTool(repoDir, 'list_files', {});
    expect(listed.files.some((f) => f.includes('lru.js'))).toBe(true);

    const read = await executeRepoTool(repoDir, 'read_file', { filePath: 'src/lru.js' });
    expect(read.content).toContain('class LruCache');

    await executeRepoTool(repoDir, 'create_branch', { branchName: 'opspilot/add-lru-size-getter' });

    const edited = await executeRepoTool(repoDir, 'edit_file', {
      filePath: 'src/lru.js',
      target: '    return v;\n  }',
      replacement: '    return v;\n  }\n  get size() { return this.map.size; }',
    });
    expect(edited.edited).toBe(true);

    const testResult = await executeRepoTool(repoDir, 'run_tests', {});
    expect(testResult.exitCode).toBe(0);

    const status = await executeRepoTool(repoDir, 'git_status', {});
    expect(status.status).toContain('lru.js');

    const commit = await executeRepoTool(repoDir, 'create_commit', {
      message: 'feat: add size getter to LruCache',
      files: ['src/lru.js'],
    });
    expect(commit.committed).toBe(true);
  });
});

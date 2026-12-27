import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tasks } from './tasks.js';

const exec = promisify(execFile);
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const mode = option('--mode', 'baseline');
const candidates = option('--candidates', null);
const output = option('--out', null);
const limit = Number(option('--limit', tasks.length));
if (!['baseline', 'reference', 'candidates'].includes(mode) || !Number.isInteger(limit) || limit < 1 ||
    (mode === 'candidates' && !candidates)) {
  throw new Error('Use --mode baseline|reference|candidates, --limit N and --candidates DIR for candidate files.');
}

const allowed = ['src/operation.js', 'README.md', 'test/candidate.test.js'];
const run = async (command, argv, cwd) => {
  try {
    const result = await exec(command, argv, { cwd, timeout: 15000, maxBuffer: 1024 * 1024 });
    return { exitCode: 0, output: (result.stdout + result.stderr).slice(0, 6000) };
  } catch (error) {
    return { exitCode: typeof error.code === 'number' ? error.code : -1,
      output: (String(error.stdout || '') + String(error.stderr || '') + String(error.message || '')).slice(0, 6000) };
  }
};
const write = async (root, file, content) => {
  const target = path.join(root, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content);
};
const solution = (task, refactor = false) => refactor
  ? 'export function solve(input) { return helper(input); }\nfunction helper(input) { ' + task.body + ' }\n'
  : 'export function solve(input) { ' + task.body + ' }\n';
const assertions = (cases) => cases.map(([input, expected]) =>
  'assert.deepEqual(solve(' + JSON.stringify(input) + '), ' + JSON.stringify(expected) + ');'
).join('\n');
const testFile = (cases) =>
  "import test from 'node:test';\nimport assert from 'node:assert/strict';\n" +
  "import { solve } from '../src/operation.js';\ntest('operation behavior', () => {\n" +
  assertions(cases) + '\n});\n';
const baselineSource = (task) => ['bug', 'feature'].includes(task.kind)
  ? 'export function solve(input) { return null; }\n' : solution(task);
const prompt = (task) => {
  const instruction = {
    bug: 'Fix the incorrect implementation.',
    feature: 'Implement the missing behavior.',
    refactor: 'Extract the implementation into a function named helper while preserving behavior.',
    documentation: 'Document solve in README.md with a Usage section and an example.',
    tests: 'Add a test in test/candidate.test.js that detects an incorrect implementation.',
  }[task.kind];
  return instruction + ' ' + task.description + ' Example ' + JSON.stringify(task.cases[1]) + '.';
};

async function runTask(task, root) {
  const dir = path.join(root, task.id);
  await fs.mkdir(dir, { recursive: true });
  await write(dir, 'package.json', JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }));
  await write(dir, 'src/operation.js', baselineSource(task));
  await write(dir, 'src/stable.js', 'export const stable = 42;\n');
  await write(dir, 'test/stable.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { stable } from '../src/stable.js';\ntest('existing behavior', () => assert.equal(stable, 42));\n");
  await write(dir, 'README.md', '# Engineering demo\n');
  for (const argv of [['init', '-q'], ['add', '.'], ['-c', 'user.name=OpsPilot Demo', '-c', 'user.email=demo@example.invalid', 'commit', '-qm', 'baseline']]) {
    const result = await run('git', argv, dir);
    if (result.exitCode !== 0) throw new Error('Cannot initialize demo repository: ' + result.output);
  }
  const commit = await run('git', ['rev-parse', 'HEAD'], dir);
  // Acceptance checks are added only after candidate files have been collected.
  const applyReference = async () => {
    if (['bug', 'feature', 'refactor'].includes(task.kind)) await write(dir, 'src/operation.js', solution(task, task.kind === 'refactor'));
    if (task.kind === 'documentation') await write(dir, 'README.md', '# solve\n\n' + task.description + '\n\n## Usage\n\nExample: solve(' + JSON.stringify(task.cases[1][0]) + ')\n');
    if (task.kind === 'tests') await write(dir, 'test/candidate.test.js', testFile([task.cases[1]]));
  };
  if (mode === 'reference') await applyReference();
  if (mode === 'candidates') {
    for (const file of allowed) {
      try { await write(dir, file, await fs.readFile(path.join(path.resolve(candidates), task.id, file))); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  await write(dir, 'test/acceptance.test.js', testFile(task.cases));
  const checks = [await run(process.execPath, ['--test'], dir)];
  let requirementMet = checks[0].exitCode === 0;
  if (task.kind === 'refactor') {
    requirementMet &&= /function\s+helper\s*\(/.test(await fs.readFile(path.join(dir, 'src/operation.js'), 'utf8'));
  }
  if (task.kind === 'documentation') {
    const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
    requirementMet &&= /usage/i.test(readme) && /solve\s*\(/.test(readme);
  }
  if (task.kind === 'tests') {
    try {
      await fs.access(path.join(dir, 'test/candidate.test.js'));
      await write(dir, 'src/operation.js', 'export function solve(input) { return null; }\n');
      const mutation = await run(process.execPath, ['--test', 'test/candidate.test.js'], dir);
      checks.push(mutation);
      requirementMet &&= mutation.exitCode !== 0;
    } catch { requirementMet = false; }
  }
  return { id: task.id, kind: task.kind, prompt: prompt(task), baseCommit: commit.output.trim(),
    outcome: requirementMet ? 'passed' : 'failed', checks };
}

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-engineering-demo-'));
const startedAt = new Date().toISOString();
const results = [];
try {
  for (const task of tasks.slice(0, limit)) {
    const start = Date.now();
    try { results.push({ ...await runTask(task, root), durationMs: Date.now() - start }); }
    catch (error) { results.push({ id: task.id, kind: task.kind, outcome: 'error', error: error.message, durationMs: Date.now() - start }); }
  }
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
const report = { mode, startedAt, completedAt: new Date().toISOString(), taskCount: results.length,
  passed: results.filter((r) => r.outcome === 'passed').length,
  failed: results.filter((r) => r.outcome === 'failed').length,
  errors: results.filter((r) => r.outcome === 'error').length,
  humanReview: 'not measured', agentPerformance: 'not measured by this runner', results };
const json = JSON.stringify(report, null, 2);
if (output) await fs.writeFile(path.resolve(output), json + '\n');
console.log(JSON.stringify({ ...report, results: undefined }));
if (report.errors || (mode !== 'baseline' && report.failed)) process.exitCode = 1;

import crypto from 'node:crypto';
import { executeRepoTool } from './repoTools.js';

/**
 * Runs a bounded, audited autonomous coding workflow inside a scoped repo workspace:
 * explore -> branch -> apply edits -> test (with optional bounded repair) -> commit -> HITL PR request.
 * Never performs external GitHub writes directly; PR creation always pauses for human approval.
 */
export async function runAutonomousCodingLoop({
  workspaceDir,
  repoFullName,
  branchName,
  taskTitle,
  edits = [],
  testCommand = null,
  testRunner = null,
  repairFn = null,
  maxRepairAttempts = 2,
  commitMessage = null,
}) {
  const steps = [];
  const sessionFiles = new Set();
  const record = (tool, args, result, status = 'ok') => {
    steps.push({
      tool,
      args,
      status,
      resultSummary: typeof result === 'string' ? result : JSON.stringify(result).slice(0, 240),
      executedAt: new Date().toISOString(),
    });
  };

  const initialStatus = await executeRepoTool(workspaceDir, 'git_status', {});
  const preexistingPaths = new Set(
    String(initialStatus.status || '')
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.slice(3).replace(/\\/g, '/').trim())
      .filter(Boolean)
  );
  const rejectPreexistingTargets = (filePath) => {
    const normalized = String(filePath || '').replace(/\\/g, '/');
    if ([...preexistingPaths].some((existing) => existing === normalized || existing.startsWith(`${normalized}/`) || normalized.startsWith(`${existing.replace(/\/$/, '')}/`))) {
      throw new Error(`Coding session cannot modify a path with pre-existing user changes: ${normalized}`);
    }
  };

  // 1. Explore repository structure
  const listed = await executeRepoTool(workspaceDir, 'list_files', {});
  record('list_files', {}, { count: listed.files.length });

  // 2. Create feature branch
  const branch = await executeRepoTool(workspaceDir, 'create_branch', { branchName });
  record('create_branch', { branchName }, branch);

  // 3. Apply multi-file edits
  for (const edit of edits) {
    rejectPreexistingTargets(edit.filePath);
    if (edit.action === 'create') {
      const res = await executeRepoTool(workspaceDir, 'create_file', {
        filePath: edit.filePath,
        content: edit.content,
      });
      sessionFiles.add(edit.filePath);
      record('create_file', { filePath: edit.filePath }, res);
    } else {
      const res = await executeRepoTool(workspaceDir, 'edit_file', {
        filePath: edit.filePath,
        target: edit.target,
        replacement: edit.replacement,
        content: edit.content,
      });
      sessionFiles.add(edit.filePath);
      record('edit_file', { filePath: edit.filePath }, res);
    }
  }

  // 4. Execute tests + bounded self-repair loop (fail-closed: never imply pass if tests did not run)
  let testResult = { passed: false, status: 'NOT_CONFIGURED', exitCode: null, logs: '' };
  let repairAttemptsUsed = 0;

  if (testRunner || testCommand) {
    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      const testStartedAt = new Date().toISOString();
      let rawRes;
      if (testRunner) {
        try {
          rawRes = await testRunner(workspaceDir, attempt);
        } catch (err) {
          rawRes = { passed: false, exitCode: null, logs: err?.message || String(err), status: 'EXECUTION_ERROR' };
        }
        testResult = {
          ...rawRes,
          passed: rawRes?.passed === true && rawRes?.exitCode === 0,
          status: rawRes?.passed === true && rawRes?.exitCode === 0
            ? rawRes.status || 'PASSED'
            : rawRes?.status === 'EXECUTION_ERROR' ? 'EXECUTION_ERROR' : 'FAILED',
          command: rawRes?.command || testCommand || 'testRunner callback',
          executionId: rawRes?.executionId || crypto.randomUUID(),
          runtimeIdentity: rawRes?.runtimeIdentity || 'local-test-runner',
        };
      } else {
        try {
          rawRes = await executeRepoTool(workspaceDir, 'run_tests', { command: testCommand });
        } catch (err) {
          rawRes = { executed: false, exitCode: null, stderr: err?.message || String(err) };
        }
        const sandboxRes = rawRes;
        const executed = Boolean(sandboxRes.executed);
        testResult = {
          passed: executed && sandboxRes.exitCode === 0,
          status: !executed ? 'POLICY_ONLY' : sandboxRes.exitCode === 0 ? 'PASSED' : 'FAILED',
          exitCode: sandboxRes.exitCode,
          logs: `${sandboxRes.stdout || ''}\n${sandboxRes.stderr || ''}`.trim(),
          sandboxed: sandboxRes.sandboxed,
          command: testCommand,
          executionId: sandboxRes.executionId || crypto.randomUUID(),
          sandboxJobId: sandboxRes.jobId || null,
          runtimeIdentity: sandboxRes.runtimeIdentity || (sandboxRes.sandboxed ? 'isolated-sandbox' : 'policy-only'),
        };
      }
      testResult.startedAt = testStartedAt;
      testResult.endedAt = new Date().toISOString();
      testResult.outputDigest = crypto.createHash('sha256').update(String(testResult.logs || '')).digest('hex');
      testResult.verificationStatus = testResult.passed ? 'verified' : 'unverified';
      record('run_tests', { attempt }, { passed: testResult.passed, status: testResult.status, exitCode: testResult.exitCode }, testResult.passed ? 'ok' : 'error');

      if (testResult.passed) break;

      const errors = await executeRepoTool(workspaceDir, 'inspect_errors', { logs: testResult.logs });
      record('inspect_errors', { attempt }, { count: errors.count });

      if (!repairFn || attempt >= maxRepairAttempts) break;
      const repairs = await repairFn({ errors, logs: testResult.logs, attempt });
      repairAttemptsUsed += 1;
      for (const r of repairs || []) {
        rejectPreexistingTargets(r.filePath);
        const res = await executeRepoTool(workspaceDir, r.action === 'create' ? 'create_file' : 'edit_file', r);
        sessionFiles.add(r.filePath);
        record(r.action === 'create' ? 'create_file' : 'edit_file', { filePath: r.filePath, repairAttempt: attempt + 1 }, res);
      }
    }
  }

  // 5. Status & local commit
  const status = await executeRepoTool(workspaceDir, 'git_status', {});
  record('git_status', {}, status);

  if (!testResult.passed || testResult.exitCode !== 0 || !testResult.executionId || !testResult.outputDigest) {
    return {
      branch: branch.branch,
      baseCommit: branch.baseCommit,
      commit: null,
      testsPassed: false,
      testStatus: testResult.status,
      testEvidence: testResult,
      repairAttemptsUsed,
      prApprovalRequest: null,
      blockedReason: 'Required verification did not succeed with recorded evidence; commit and PR approval were not created.',
      steps,
    };
  }

  const commitMsg = commitMessage || `feat(opspilot): ${taskTitle.slice(0, 72)}`;
  const commit = await executeRepoTool(workspaceDir, 'create_commit', { message: commitMsg, files: [...sessionFiles] });
  record('create_commit', { message: commitMsg }, commit);

  // 6. HITL Pull Request Gate (never pushes directly to GitHub)
  const prGate = await executeRepoTool(workspaceDir, 'create_pull_request', {
    repoFullName,
    title: taskTitle,
    headBranch: branchName,
    baseBranch: 'main',
    body: `Tests: ${testResult.status} (passed: ${testResult.passed}, repair attempts: ${repairAttemptsUsed})`,
  });
  record('create_pull_request', { repoFullName, headBranch: branchName }, { requiresApproval: true }, 'approval_required');

  return {
    branch: branch.branch,
    baseCommit: branch.baseCommit,
    commit,
    testsPassed: testResult.passed,
    testStatus: testResult.status,
    testEvidence: testResult,
    repairAttemptsUsed,
    prApprovalRequest: prGate,
    steps,
  };
}

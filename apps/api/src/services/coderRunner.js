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
  const record = (tool, args, result, status = 'ok') => {
    steps.push({
      tool,
      args,
      status,
      resultSummary: typeof result === 'string' ? result : JSON.stringify(result).slice(0, 240),
      executedAt: new Date().toISOString(),
    });
  };

  // 1. Explore repository structure
  const listed = await executeRepoTool(workspaceDir, 'list_files', {});
  record('list_files', {}, { count: listed.files.length });

  // 2. Create feature branch
  const branch = await executeRepoTool(workspaceDir, 'create_branch', { branchName });
  record('create_branch', { branchName }, branch);

  // 3. Apply multi-file edits
  for (const edit of edits) {
    if (edit.action === 'create') {
      const res = await executeRepoTool(workspaceDir, 'create_file', {
        filePath: edit.filePath,
        content: edit.content,
      });
      record('create_file', { filePath: edit.filePath }, res);
    } else {
      const res = await executeRepoTool(workspaceDir, 'edit_file', {
        filePath: edit.filePath,
        target: edit.target,
        replacement: edit.replacement,
        content: edit.content,
      });
      record('edit_file', { filePath: edit.filePath }, res);
    }
  }

  // 4. Execute tests + bounded self-repair loop (fail-closed: never imply pass if tests did not run)
  let testResult = { passed: false, status: 'NOT_CONFIGURED', exitCode: null, logs: '' };
  let repairAttemptsUsed = 0;

  if (testRunner || testCommand) {
    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      if (testRunner) {
        const rawRes = await testRunner(workspaceDir, attempt);
        testResult = {
          ...rawRes,
          status: rawRes.status || (rawRes.passed ? 'PASSED' : 'FAILED'),
        };
      } else {
        const sandboxRes = await executeRepoTool(workspaceDir, 'run_tests', { command: testCommand });
        const executed = Boolean(sandboxRes.executed);
        testResult = {
          passed: executed && sandboxRes.exitCode === 0,
          status: !executed ? 'POLICY_ONLY' : sandboxRes.exitCode === 0 ? 'PASSED' : 'FAILED',
          exitCode: sandboxRes.exitCode,
          logs: `${sandboxRes.stdout || ''}\n${sandboxRes.stderr || ''}`.trim(),
          sandboxed: sandboxRes.sandboxed,
        };
      }
      record('run_tests', { attempt }, { passed: testResult.passed, status: testResult.status, exitCode: testResult.exitCode }, testResult.passed ? 'ok' : 'error');

      if (testResult.passed) break;

      const errors = await executeRepoTool(workspaceDir, 'inspect_errors', { logs: testResult.logs });
      record('inspect_errors', { attempt }, { count: errors.count });

      if (!repairFn || attempt >= maxRepairAttempts) break;
      const repairs = await repairFn({ errors, logs: testResult.logs, attempt });
      repairAttemptsUsed += 1;
      for (const r of repairs || []) {
        const res = await executeRepoTool(workspaceDir, r.action === 'create' ? 'create_file' : 'edit_file', r);
        record(r.action === 'create' ? 'create_file' : 'edit_file', { filePath: r.filePath, repairAttempt: attempt + 1 }, res);
      }
    }
  }

  // 5. Status & local commit
  const status = await executeRepoTool(workspaceDir, 'git_status', {});
  record('git_status', {}, status);

  const commitMsg = commitMessage || `feat(opspilot): ${taskTitle.slice(0, 72)}`;
  const commit = await executeRepoTool(workspaceDir, 'create_commit', { message: commitMsg });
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
    commit,
    testsPassed: testResult.passed,
    testStatus: testResult.status,
    repairAttemptsUsed,
    prApprovalRequest: prGate,
    steps,
  };
}

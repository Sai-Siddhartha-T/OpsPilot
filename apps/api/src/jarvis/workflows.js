import { z } from 'zod';
import { WorkflowRun } from '../models/workflowRun.js';
import { writeAuditLog } from '../services/audit.js';
import { dispatchTool } from './toolDispatcher.js';
import { Errors } from '../utils/errors.js';

const sprintAnalyzeInput = z.object({}).default({});
const ciDiagnoseInput = z.object({ repoFullName: z.string().optional() }).default({});
const releaseReadinessInput = z.object({}).default({});
const taskBatchInput = z.object({
  tasks: z.array(z.object({ title: z.string().min(2).max(200), priority: z.enum(['critical', 'high', 'medium', 'low']).optional() })).min(1).max(20),
});

/**
 * Phase 6 — Evidence-backed multi-step engineering workflows.
 * Every step runs through the governed `dispatchTool` pipeline (tenant-scoped, RBAC, audited).
 * Never invents records or bypasses HITL for consequential writes.
 */
async function runStep(toolName, args, ctx, options = {}) {
  const maxRetries = options.retries ?? 1;
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await dispatchTool({
        name: toolName,
        args,
        source: ctx.source || 'api',
        threadId: ctx.threadId || null,
        workspaceId: ctx.workspaceId || null,
        tenant: ctx.tenant,
        auth: ctx.auth,
        requestId: ctx.requestId,
        ip: ctx.ip,
      });
      return { toolName, status: res.status, executionId: res.executionId, data: res.data };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

export const ENGINEERING_WORKFLOWS = {
  'sprint.analyze_workload': async (rawArgs, ctx) => {
    sprintAnalyzeInput.parse(rawArgs);
    const steps = await Promise.all([
      runStep('sprint.list', {}, ctx),
      runStep('workitem.list', { limit: 100 }, ctx),
      runStep('team.list_members', {}, ctx),
    ]);
    const [sprintsStep, itemsStep, teamStep] = steps;
    const openItems = (itemsStep.data?.items || []).filter((i) => i.status !== 'done');
    const unassignedCount = openItems.filter((i) => !i.assigneeId).length;
    return {
      workflow: 'sprint.analyze_workload',
      status: 'succeeded',
      stepsCompleted: steps.map((s) => ({ tool: s.toolName, executionId: s.executionId, status: s.status })),
      summary: {
        activeSprints: (sprintsStep.data?.sprints || []).filter((s) => s.status === 'active').length,
        totalOpenItems: openItems.length,
        unassignedItems: unassignedCount,
        teamMembers: teamStep.data?.memberCount ?? 0,
      },
      recommendations: unassignedCount > 0
        ? [`${unassignedCount} open work item(s) are unassigned — review before sprint commitment.`]
        : ['All open work items have assignees or no open items exist.'],
    };
  },

  'github.diagnose_ci': async (rawArgs, ctx) => {
    const args = ciDiagnoseInput.parse(rawArgs);
    const steps = await Promise.all([
      runStep('github.list_repositories', {}, ctx),
      runStep('github.list_webhook_events', { limit: 50 }, ctx),
      runStep('github.list_commits', { repoFullName: args.repoFullName, limit: 25 }, ctx),
      runStep('github.list_pull_requests', { state: 'open', limit: 25 }, ctx),
    ]);
    const [reposStep, eventsStep, commitsStep, prsStep] = steps;
    const failedEvents = (eventsStep.data?.events || []).filter(
      (e) =>
        (e.event === 'workflow_run' || e.event === 'check_run' || e.event === 'check_suite') &&
        e.status === 'failed'
    );
    return {
      workflow: 'github.diagnose_ci',
      status: 'succeeded',
      stepsCompleted: steps.map((s) => ({ tool: s.toolName, executionId: s.executionId, status: s.status })),
      summary: {
        connectedRepos: reposStep.data?.count ?? 0,
        recentCommits: commitsStep.data?.count ?? 0,
        openPullRequests: prsStep.data?.count ?? 0,
        failedCiWebhookEvents: failedEvents.length,
      },
      evidence: {
        latestCommitSha: commitsStep.data?.commits?.[0]?.sha || null,
        failedDeliveries: failedEvents.slice(0, 5).map((e) => ({
          deliveryId: e.deliveryId,
          event: e.event,
          repositoryFullName: e.repositoryFullName,
          error: e.error || null,
        })),
      },
    };
  },

  'release.assess_readiness': async (rawArgs, ctx) => {
    releaseReadinessInput.parse(rawArgs);
    const steps = await Promise.all([
      runStep('sprint.list', {}, ctx),
      runStep('workitem.list', { type: 'bug', limit: 100 }, ctx),
      runStep('github.list_pull_requests', { state: 'open', limit: 50 }, ctx),
      runStep('incident.list', { limit: 50 }, ctx),
      runStep('release.list', { limit: 10 }, ctx),
    ]);
    const [sprintsStep, bugsStep, prsStep, incidentsStep, releasesStep] = steps;
    const unresolvedBugs = (bugsStep.data?.items || []).filter((b) => b.status !== 'done');
    const criticalBugs = unresolvedBugs.filter((b) => b.priority === 'critical' || b.priority === 'high');
    const openIncidents = (incidentsStep.data?.incidents || []).filter((i) => i.status !== 'resolved');
    const openPrs = prsStep.data?.count ?? 0;

    const blockers = [];
    if (openIncidents.length > 0) blockers.push(`${openIncidents.length} unresolved incident(s)`);
    if (criticalBugs.length > 0) blockers.push(`${criticalBugs.length} high/critical unresolved bug(s)`);
    if (openPrs > 5) blockers.push(`${openPrs} open pull requests awaiting review/merge`);

    const riskLevel = openIncidents.length > 0 || criticalBugs.length > 0
      ? 'high'
      : openPrs > 0 || unresolvedBugs.length > 0
        ? 'medium'
        : 'low';

    return {
      workflow: 'release.assess_readiness',
      status: 'succeeded',
      stepsCompleted: steps.map((s) => ({ tool: s.toolName, executionId: s.executionId, status: s.status })),
      readiness: {
        riskLevel,
        readyForRelease: blockers.length === 0,
        blockers,
        counts: {
          sprints: sprintsStep.data?.count ?? 0,
          unresolvedBugs: unresolvedBugs.length,
          criticalOrHighBugs: criticalBugs.length,
          openPullRequests: openPrs,
          openIncidents: openIncidents.length,
          recentReleases: releasesStep.data?.count ?? 0,
        },
      },
    };
  },

  'ops.analyze_risks': async (_rawArgs, ctx) => {
    const settled = await Promise.allSettled([
      runStep('project.list', { limit: 50 }, ctx),
      runStep('workitem.list', { type: 'bug', limit: 100 }, ctx),
      runStep('sprint.list', { limit: 50 }, ctx),
      runStep('incident.list', { limit: 50 }, ctx),
    ]);

    const labels = ['projects', 'unresolvedBugs', 'sprints', 'incidents'];
    const coverage = {};
    const evidence = [];
    const failures = [];
    const results = {};

    settled.forEach((s, idx) => {
      const label = labels[idx];
      if (s.status === 'fulfilled') {
        coverage[label] = 'retrieved';
        results[label] = s.value.data;
        evidence.push({ source: label, toolName: s.value.toolName, executionId: s.value.executionId });
      } else {
        coverage[label] = 'failed';
        failures.push({ source: label, error: s.reason?.message || 'Retrieval failed' });
      }
    });

    const projects = results.projects?.projects || [];
    const bugs = (results.unresolvedBugs?.items || []).filter((b) => b.status !== 'done');
    const highBugs = bugs.filter((b) => b.priority === 'critical' || b.priority === 'high');
    const sprints = results.sprints?.sprints || [];
    const activeSprints = sprints.filter((s) => s.status === 'active');
    const openIncidents = (results.incidents?.incidents || []).filter((i) => i.status !== 'resolved');

    // Derive ONLY evidence-backed risks — never invent incidents or metrics
    const risks = [];
    if (openIncidents.length > 0) {
      risks.push({
        rank: risks.length + 1,
        severity: 'high',
        title: `${openIncidents.length} open operational incident(s)`,
        recordRefs: openIncidents.slice(0, 5).map((i) => i.title),
        metric: { openIncidents: openIncidents.length },
      });
    }
    if (highBugs.length > 0) {
      risks.push({
        rank: risks.length + 1,
        severity: 'high',
        title: `${highBugs.length} unresolved high/critical bug(s)`,
        recordRefs: highBugs.slice(0, 5).map((b) => b.issueKey || b.title),
        metric: { highOrCriticalBugs: highBugs.length, totalUnresolvedBugs: bugs.length },
      });
    } else if (bugs.length > 0) {
      risks.push({
        rank: risks.length + 1,
        severity: 'medium',
        title: `${bugs.length} unresolved bug(s) in backlog`,
        recordRefs: bugs.slice(0, 5).map((b) => b.issueKey || b.title),
        metric: { totalUnresolvedBugs: bugs.length },
      });
    }
    if (projects.length > 0 && activeSprints.length === 0 && coverage.sprints === 'retrieved') {
      risks.push({
        rank: risks.length + 1,
        severity: 'low',
        title: `${projects.length} project(s) with no active sprint`,
        recordRefs: projects.slice(0, 5).map((p) => p.key || p.name),
        metric: { projects: projects.length, activeSprints: 0 },
      });
    }

    return {
      workflow: 'ops.analyze_risks',
      status: failures.length > 0 ? 'partially_succeeded' : 'succeeded',
      stepsCompleted: evidence.map((e) => ({
        tool: e.toolName,
        executionId: e.executionId,
        status: 'succeeded',
      })),
      coverage,
      partialFailures: failures,
      evidence,
      counts: {
        activeProjects: projects.length,
        unresolvedBugs: bugs.length,
        highOrCriticalBugs: highBugs.length,
        activeSprints: activeSprints.length,
        openIncidents: openIncidents.length,
      },
      topRisks: risks.slice(0, 3),
      note:
        risks.length === 0
          ? 'No active incidents, unresolved bugs, or sprint risks found in current organization records.'
          : null,
    };
  },

  'task.plan_batch': async (rawArgs, ctx) => {
    const parsed = taskBatchInput.safeParse(rawArgs);
    if (!parsed.success) {
      throw Errors.badRequest(`Invalid task batch arguments: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    }
    const existingStep = await runStep('workitem.list', { limit: 100 }, ctx);
    const existingTitles = new Set(
      (existingStep.data?.items || []).map((i) => String(i.title || '').trim().toLowerCase())
    );
    const toCreate = [];
    const duplicates = [];
    for (const t of parsed.data.tasks) {
      const key = t.title.trim().toLowerCase();
      if (existingTitles.has(key)) {
        duplicates.push(t.title);
      } else {
        existingTitles.add(key);
        toCreate.push({ title: t.title.trim(), priority: t.priority || 'medium', status: 'planned_requires_approval' });
      }
    }
    return {
      workflow: 'task.plan_batch',
      status: 'planned',
      stepsCompleted: [{ tool: existingStep.toolName, executionId: existingStep.executionId, status: existingStep.status }],
      plannedCount: toCreate.length,
      duplicateCount: duplicates.length,
      plannedTasks: toCreate,
      duplicates,
    };
  },
};

export async function runEngineeringWorkflow({
  workflow,
  args = {},
  ctx,
  idempotencyKey = null,
  timeoutMs = 30_000,
}) {
  const runner = ENGINEERING_WORKFLOWS[workflow];
  if (!runner) {
    throw Errors.notFound(`Engineering workflow "${workflow}"`);
  }
  const orgId = ctx?.tenant?.orgId;
  const userId = ctx?.auth?.userId;
  const cleanKey =
    typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : null;

  // Idempotency: return existing persisted run for identical (orgId, workflow, idempotencyKey)
  if (orgId && cleanKey) {
    const existing = await WorkflowRun.findOne({ orgId, workflow, idempotencyKey: cleanKey }).lean();
    if (existing) {
      return {
        ...(existing.result || {}),
        runId: String(existing._id),
        workflow: existing.workflow,
        status: existing.status,
        stepsCompleted: existing.stepsCompleted || [],
        deduplicated: true,
      };
    }
  }

  const startedAt = Date.now();
  const boundedTimeout = Math.min(Math.max(Number(timeoutMs) || 30_000, 1000), 120_000);
  const runDoc =
    orgId && userId
      ? await WorkflowRun.create({
          orgId,
          userId,
          workspaceId: ctx.workspaceId || null,
          threadId: ctx.threadId || null,
          source: ctx.source || 'api',
          workflow,
          idempotencyKey: cleanKey,
          status: 'running',
          timeoutMs: boundedTimeout,
        })
      : null;

  let timer;
  try {
    const result = await Promise.race([
      runner(args, ctx),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Workflow "${workflow}" timed out after ${boundedTimeout}ms`)),
          boundedTimeout
        );
      }),
    ]);
    clearTimeout(timer);
    if (runDoc) {
      const durationMs = Date.now() - startedAt;
      await WorkflowRun.updateOne(
        { _id: runDoc._id, status: 'running' },
        {
          $set: {
            status: result.status || 'succeeded',
            stepsCompleted: result.stepsCompleted || [],
            result,
            durationMs,
            completedAt: new Date(),
          },
        }
      );
      await writeAuditLog({
        orgId,
        actorType: 'user',
        actorId: String(userId),
        action: 'jarvis.workflow.completed',
        resourceType: 'workflow_run',
        resourceId: String(runDoc._id),
        traceId: ctx.requestId,
        metadata: { workflow, status: result.status || 'succeeded', durationMs },
        ip: ctx.ip,
      });
      return { ...result, runId: String(runDoc._id), deduplicated: false };
    }
    return result;
  } catch (err) {
    clearTimeout(timer);
    if (runDoc) {
      await WorkflowRun.updateOne(
        { _id: runDoc._id, status: 'running' },
        {
          $set: {
            status: 'failed',
            error: err?.message || 'Workflow execution failed',
            durationMs: Date.now() - startedAt,
            completedAt: new Date(),
          },
        }
      );
    }
    throw err;
  }
}

export async function cancelWorkflowRun({ orgId, runId, actorId, requestId, ip }) {
  const run = await WorkflowRun.findOneAndUpdate(
    { _id: runId, orgId, status: { $in: ['running', 'planned'] } },
    { $set: { status: 'cancelled', cancelledAt: new Date(), completedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!run) {
    throw Errors.notFound('Active workflow run');
  }
  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(actorId),
    action: 'jarvis.workflow.cancelled',
    resourceType: 'workflow_run',
    resourceId: String(run._id),
    traceId: requestId,
    metadata: { workflow: run.workflow },
    ip,
  });
  return run;
}

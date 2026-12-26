import { z } from 'zod';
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
async function runStep(toolName, args, ctx) {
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

export async function runEngineeringWorkflow({ workflow, args = {}, ctx }) {
  const runner = ENGINEERING_WORKFLOWS[workflow];
  if (!runner) {
    throw Errors.notFound(`Engineering workflow "${workflow}"`);
  }
  return runner(args, ctx);
}

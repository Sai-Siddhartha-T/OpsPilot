import { CodingSession } from '../models/codingSession.js';
import { AIActionRequest } from '../models/ai.js';

// Only completed, recorded commands contribute to verification metrics.
export function executedChecks(session) {
  return (session.verificationRuns || []).filter((run) =>
    run.command && run.startedAt && run.completedAt &&
    (run.status === 'timed_out' ||
      (Number.isInteger(run.exitCode) &&
        ((run.status === 'passed' && run.exitCode === 0) ||
          (run.status === 'failed' && run.exitCode !== 0))))
  );
}

export function evidenceOutcome(session) {
  if (session.status === 'failed' || session.status === 'policy_blocked') return 'failed';
  if (session.status === 'rejected') return 'rejected';
  if (!['completed', 'pr_opened'].includes(session.status)) return 'incomplete';
  const latest = new Map();
  for (const run of session.verificationRuns || []) latest.set(run.kind, run);
  const checks = executedChecks(session);
  if (session.commitSha && [...latest.values()].some((run) =>
    run.testedCommit === session.commitSha && ['failed', 'timed_out'].includes(run.status) && checks.includes(run)
  )) return 'failed';
  if (!session.baseCommit || !session.commitSha || session.commitSha === session.baseCommit || !latest.has('test') ||
      [...latest.values()].some((run) => run.status !== 'passed' || !checks.includes(run) || run.testedCommit !== session.commitSha)) return 'unverified';
  return 'successful';
}

const average = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const fraction = (n, d) => d ? n / d : null;

export function summarizeEvidence(records) {
  const outcomes = { successful: 0, failed: 0, rejected: 0, incomplete: 0, unverified: 0 };
  const tests = { passed: 0, failed: 0, timed_out: 0 };
  const approvals = { accepted: 0, rejected: 0, pending: 0 };
  const agents = new Map();
  const durations = [], costs = [];
  let total = 0, humanKnown = 0, withoutHuman = 0, toolFailures = 0, recoveryKnown = 0, recovered = 0;
  for (const record of records) {
    total++;
    const outcome = evidenceOutcome(record);
    outcomes[outcome]++;
    for (const run of executedChecks(record)) if (run.kind === 'test') tests[run.status]++;
    const approval = record.approvalAction?.status;
    if (['approved', 'executing', 'executed'].includes(approval)) approvals.accepted++;
    else if (approval === 'rejected') approvals.rejected++;
    else if (approval === 'pending_approval') approvals.pending++;
    if (outcome === 'successful') {
      if (typeof record.humanIntervention === 'boolean') {
        humanKnown++;
        if (!record.humanIntervention) withoutHuman++;
      }
      const start = new Date(record.executionStartedAt || NaN).getTime();
      const end = new Date(record.executionCompletedAt || NaN).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) durations.push(end - start);
      if (typeof record.estimatedCostUsd === 'number') costs.push(record.estimatedCostUsd);
    }
    if (typeof record.recoveredAfterFailure === 'boolean') {
      recoveryKnown++;
      if (record.recoveredAfterFailure) recovered++;
    }
    toolFailures += (record.toolSteps || []).filter((step) => step.status === 'error').length;
    for (const stage of record.agentStages || []) {
      const entry = agents.get(stage.agent) || { agent: stage.agent, completed: 0, failed: 0, incomplete: 0 };
      if (stage.status in entry) entry[stage.status]++;
      agents.set(stage.agent, entry);
    }
  }
  const testCount = tests.passed + tests.failed + tests.timed_out;
  const decided = approvals.accepted + approvals.rejected;
  return {
    total, outcomes, tests, approvals,
    testPassRate: fraction(tests.passed, testCount),
    approvalRate: fraction(approvals.accepted, decided),
    rejectionRate: fraction(approvals.rejected, decided),
    withoutHuman, humanKnown,
    averageSuccessfulDurationMs: average(durations), durationSampleCount: durations.length,
    averageSuccessfulEstimatedCostUsd: average(costs), costSampleCount: costs.length,
    toolFailures, recoveryKnown, recovered, recoveryRate: fraction(recovered, recoveryKnown),
    agents: [...agents.values()].sort((a, b) => a.agent.localeCompare(b.agent)),
  };
}

export async function getEngineeringEvidence({ orgId, from, to, repository, outcome, page = 1, limit = 25 }) {
  const match = { orgId };
  if (repository) match.repoFullName = repository;
  if (from || to) match.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const cursor = CodingSession.aggregate([
    { $match: match },
    { $sort: { createdAt: -1, _id: -1 } },
    { $lookup: {
      from: AIActionRequest.collection.name,
      let: { id: '$approvalActionId', org: '$orgId' },
      pipeline: [
        { $match: { $expr: { $and: [{ $eq: ['$_id', '$$id'] }, { $eq: ['$orgId', '$$org'] }] } } },
        { $project: { status: 1 } },
      ],
      as: 'linkedApproval',
    } },
    { $project: {
      repoFullName: 1, baseCommit: 1, commitSha: 1, status: 1, createdAt: 1,
      verificationRuns: 1, agentStages: 1, toolSteps: 1, executionStartedAt: 1,
      executionCompletedAt: 1, recoveredAfterFailure: 1, humanIntervention: 1,
      estimatedCostUsd: 1, repairAttempts: 1, linkedApproval: 1,
    } },
  ]).cursor({ batchSize: 100 });
  // Stream records so the summary covers the full matching period without retaining it all.
  const accumulator = createEvidenceAccumulator();
  const rows = [];
  let matched = 0;
  for await (const record of cursor) {
    record.approvalAction = record.linkedApproval?.[0] || null;
    const result = evidenceOutcome(record);
    if (outcome && result !== outcome) continue;
    accumulator.add(record);
    if (matched >= (page - 1) * limit && rows.length < limit) {
      const { linkedApproval, approvalAction, toolSteps, ...details } = record;
      rows.push({ ...details, outcome: result, approvalStatus: approvalAction?.status || null });
    }
    matched++;
  }
  return { summary: accumulator.summary(), rows, page, limit, total: matched };
}

function createEvidenceAccumulator() {
  // Summarize in bounded batches, retaining aggregate counts and weighted averages.
  const parts = [];
  let batch = [];
  const flush = () => { if (batch.length) { parts.push(summarizeEvidence(batch)); batch = []; } };
  return {
    add(record) { batch.push(record); if (batch.length === 100) flush(); },
    summary() {
      flush();
      const result = summarizeEvidence([]);
      const agents = new Map();
      let durationSum = 0, costSum = 0;
      for (const part of parts) {
        for (const key of ['total', 'withoutHuman', 'humanKnown', 'toolFailures', 'recoveryKnown', 'recovered', 'durationSampleCount', 'costSampleCount']) result[key] += part[key];
        for (const group of ['outcomes', 'tests', 'approvals']) {
          for (const key of Object.keys(result[group])) result[group][key] += part[group][key];
        }
        durationSum += (part.averageSuccessfulDurationMs || 0) * part.durationSampleCount;
        costSum += (part.averageSuccessfulEstimatedCostUsd || 0) * part.costSampleCount;
        for (const agent of part.agents) {
          const entry = agents.get(agent.agent) || { agent: agent.agent, completed: 0, failed: 0, incomplete: 0 };
          for (const key of ['completed', 'failed', 'incomplete']) entry[key] += agent[key];
          agents.set(agent.agent, entry);
        }
      }
      const tests = result.tests;
      const decided = result.approvals.accepted + result.approvals.rejected;
      result.testPassRate = fraction(tests.passed, tests.passed + tests.failed + tests.timed_out);
      result.approvalRate = fraction(result.approvals.accepted, decided);
      result.rejectionRate = fraction(result.approvals.rejected, decided);
      result.recoveryRate = fraction(result.recovered, result.recoveryKnown);
      result.averageSuccessfulDurationMs = fraction(durationSum, result.durationSampleCount);
      result.averageSuccessfulEstimatedCostUsd = fraction(costSum, result.costSampleCount);
      result.agents = [...agents.values()].sort((a, b) => a.agent.localeCompare(b.agent));
      return result;
    },
  };
}

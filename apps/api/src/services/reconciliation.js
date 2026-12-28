import { ToolExecution } from '../models/toolExecution.js';
import { writeAuditLog } from './audit.js';
import { Errors } from '../utils/errors.js';

/**
 * Per-operation reconciliation registry for ambiguous external writes.
 * Each checker performs a read-only probe against external state to determine
 * whether the timed-out write actually took effect (`applied`), definitely did
 * not (`not_applied`), or remains indeterminate (`indeterminate`).
 */
const defaultReconcilers = new Map([
  [
    'github.create_pr',
    async ({ execution, externalLookup }) => {
      if (typeof externalLookup !== 'function') {
        return { outcome: 'indeterminate', externalRef: null, note: 'GitHub read-only probe not configured for this execution' };
      }
      return externalLookup({ execution, type: 'pull_request' });
    },
  ],
  [
    'github.sync_now',
    async ({ execution, externalLookup }) => {
      if (typeof externalLookup !== 'function') {
        return { outcome: 'indeterminate', externalRef: null, note: 'GitHub sync state probe not configured for this execution' };
      }
      return externalLookup({ execution, type: 'sync_state' });
    },
  ],
]);

export async function reconcileAmbiguousExecution({
  orgId,
  executionId,
  actorId,
  requestId = null,
  ip = null,
  externalLookup = null,
  manualResolution = null,
}) {
  const execution = await ToolExecution.findOne({ _id: executionId, orgId }).lean();
  if (!execution) {
    throw Errors.notFound('Tool execution');
  }
  if (execution.status !== 'ambiguous') {
    throw Errors.conflict(`Execution status is "${execution.status}", not "ambiguous"`);
  }

  let probe;
  if (manualResolution && ['applied', 'not_applied', 'indeterminate'].includes(manualResolution.outcome)) {
    probe = {
      outcome: manualResolution.outcome,
      externalRef: manualResolution.externalRef ? String(manualResolution.externalRef).slice(0, 200) : null,
      note: manualResolution.note ? String(manualResolution.note).slice(0, 400) : 'Operator-supplied reconciliation',
    };
  } else {
    const checker = defaultReconcilers.get(execution.toolName);
    probe = checker
      ? await checker({ execution, externalLookup })
      : { outcome: 'indeterminate', externalRef: null, note: `No automatic reconciler registered for "${execution.toolName}"` };
  }

  const outcome = ['applied', 'not_applied', 'indeterminate'].includes(probe?.outcome)
    ? probe.outcome
    : 'indeterminate';

  const now = new Date();
  const nextStatus = outcome === 'applied' ? 'succeeded' : outcome === 'not_applied' ? 'failed' : 'ambiguous';
  const retryAllowed = outcome === 'not_applied';

  const updated = await ToolExecution.findOneAndUpdate(
    { _id: execution._id, orgId, status: 'ambiguous' },
    {
      $set: {
        status: nextStatus,
        resultSummary: {
          ...(execution.resultSummary && typeof execution.resultSummary === 'object' ? execution.resultSummary : {}),
          outcome,
          externalRef: probe?.externalRef || null,
          retryAllowed,
          reconciliationRequired: outcome === 'indeterminate',
        },
        reconciliation: {
          state: outcome,
          reconciledAt: now,
          reconciledBy: String(actorId),
          externalRef: probe?.externalRef || null,
          retryAllowed,
          note: probe?.note ? String(probe.note).slice(0, 400) : null,
        },
      },
    },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw Errors.conflict('Execution was concurrently reconciled');
  }

  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(actorId),
    action: 'jarvis.execution.reconciled',
    resourceType: 'tool_execution',
    resourceId: String(updated._id),
    traceId: requestId,
    metadata: {
      toolName: updated.toolName,
      outcome,
      nextStatus,
      retryAllowed,
      externalRef: probe?.externalRef || null,
    },
    ip,
  });

  return updated;
}

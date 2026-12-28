import { useState } from 'react';
import { Check, FileDiff, Lock, X } from 'lucide-react';
import { hasPermission } from '@opspilot/shared';
import { formatRelativeTime } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { ApprovalDecisionDialog } from './ApprovalDecisionDialog.jsx';
import { ApprovalDiffDialog } from './ApprovalDiffDialog.jsx';
import { ApprovalStatus } from './ApprovalStatus.jsx';
import { isHighRiskLevel, RiskBadge } from './RiskBadge.jsx';
import { useApprovalActions } from './useApprovalActions.js';
import { useApproval } from './useApprovals.js';

export function ApprovalCard({ action: initialAction, compact = false }) {
  const role = useAuthStore((s) => s.role);
  const { data: freshRes } = useApproval(initialAction?._id, initialAction);
  const action = freshRes?.data || initialAction;

  const { approveMutation, rejectMutation } = useApprovalActions();
  const [diffOpen, setDiffOpen] = useState(false);
  const [decisionMode, setDecisionMode] = useState(null);

  if (!action) return null;

  const highRisk = isHighRiskLevel(action.riskLevel);
  const requiredPerm = highRisk ? 'ai:approve_high_risk' : 'ai:approve_standard';
  const canApprove = role ? hasPermission(role, requiredPerm) : false;
  const isPending = action.status === 'pending_approval';
  const busy = approveMutation.isPending || rejectMutation.isPending;

  const handleApproveClick = () => {
    if (highRisk) {
      setDecisionMode('approve');
    } else {
      approveMutation.mutate({
        id: action._id,
        payloadVersion: action.payloadVersion ?? 1,
        payloadHash: action.payloadHash,
      });
    }
  };

  return (
    <>
      <Card
        className={
          compact
            ? 'space-y-2.5 border-amber-500/25 bg-amber-500/[0.04] p-3.5'
            : 'space-y-3 border-border-subtle p-4'
        }
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <RiskBadge level={action.riskLevel} />
              <ApprovalStatus status={action.status} />
              <Badge className="font-mono text-[13px]">{action.actionType}</Badge>
              <span className="font-mono text-[13px] text-slate-500">
                #{String(action._id).slice(-6)} • v{action.payloadVersion ?? 1}
              </span>
            </div>
            <p className="text-xs font-semibold text-white">{action.title}</p>
            {action.rationale && (
              <p className="text-[13px] leading-relaxed text-slate-400">{action.rationale}</p>
            )}
          </div>
          <span className="font-mono text-[13px] text-slate-500">
            {formatRelativeTime(action.createdAt)}
          </span>
        </div>

        {/* Execution Result / Error */}
        {action.executionResult && (
          <div
            className={`rounded-lg border px-3 py-2 font-mono text-[13px] ${
              action.status === 'failed'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
            }`}
          >
            {action.executionResult.issueKey
              ? `Created work item ${action.executionResult.issueKey}`
              : action.executionResult.error
                ? `Error: ${action.executionResult.error}`
                : action.executionResult.note || JSON.stringify(action.executionResult)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button type="button" variant="secondary" size="sm" onClick={() => setDiffOpen(true)}>
            <FileDiff className="h-3.5 w-3.5" />
            Inspect Changes
          </Button>

          {isPending && (
            <>
              <Button
                type="button"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-500 text-white"
                disabled={!canApprove || busy}
                onClick={handleApproveClick}
                title={!canApprove ? `Requires ${requiredPerm}` : 'Approve action'}
              >
                {canApprove ? <Check className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                Approve
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={!canApprove || busy}
                onClick={() => setDecisionMode('reject')}
              >
                <X className="h-3.5 w-3.5" />
                Reject
              </Button>
              {!canApprove && (
                <span className="text-[13px] text-amber-300/90">
                  Requires <code className="font-mono">{requiredPerm}</code>
                </span>
              )}
            </>
          )}
        </div>
      </Card>

      <ApprovalDiffDialog open={diffOpen} onOpenChange={setDiffOpen} action={action} />
      <ApprovalDecisionDialog
        open={Boolean(decisionMode)}
        onOpenChange={(open) => !open && setDecisionMode(null)}
        mode={decisionMode || 'approve'}
        action={action}
        isPending={busy}
        onConfirm={(note) => {
          if (decisionMode === 'reject') {
            rejectMutation.mutate({ id: action._id, note });
          } else {
            approveMutation.mutate({
              id: action._id,
              payloadVersion: action.payloadVersion ?? 1,
              payloadHash: action.payloadHash,
              note,
            });
          }
        }}
      />
    </>
  );
}

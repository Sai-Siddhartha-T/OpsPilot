import { useState } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Button, Textarea } from '@/components/ui/primitives';
import { RiskBadge } from './RiskBadge.jsx';

export function ApprovalDecisionDialog({
  open,
  onOpenChange,
  mode = 'approve',
  action,
  onConfirm,
  isPending = false,
}) {
  const [note, setNote] = useState('');
  if (!action) return null;

  const isReject = mode === 'reject';

  const handleConfirm = () => {
    onConfirm(note.trim());
    setNote('');
    onOpenChange(false);
  };

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm" />
        <AlertDialog.Content className="glass-panel fixed left-1/2 top-1/2 z-[61] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border-strong p-6 shadow-2xl space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <AlertDialog.Title className="text-base font-semibold text-white">
                {isReject ? 'Reject AI Action' : 'Confirm High-Risk Approval'}
              </AlertDialog.Title>
              <RiskBadge level={action.riskLevel} />
            </div>
            <AlertDialog.Description className="text-xs leading-relaxed text-slate-400">
              {isReject
                ? `Rejecting "${action.title}" will prevent execution and record your decision in the immutable audit log.`
                : `Approving "${action.title}" (${action.actionType}) authorizes backend execution against ${action.targetResource || 'the target resource'}.`}
            </AlertDialog.Description>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-300">
              {isReject ? 'Rejection reason (optional)' : 'Approval note (optional)'}
            </label>
            <Textarea
              className="min-h-[70px] text-xs"
              placeholder={isReject ? 'Explain why this action should not execute...' : 'Add audit context...'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="secondary" size="sm">
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button
              type="button"
              size="sm"
              variant={isReject ? 'danger' : 'primary'}
              className={!isReject ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : ''}
              onClick={handleConfirm}
              disabled={isPending}
            >
              {isReject ? 'Confirm Reject' : 'Confirm Approve & Execute'}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const STATUS_MAP = {
  pending_approval: {
    label: 'Pending Approval',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    Icon: Clock,
  },
  approved: {
    label: 'Approved',
    className: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    Icon: CheckCircle2,
  },
  executing: {
    label: 'Executing',
    className: 'border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan',
    Icon: Loader2,
    spin: true,
  },
  executed: {
    label: 'Executed Successfully',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    Icon: CheckCircle2,
  },
  rejected: {
    label: 'Rejected',
    className: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    Icon: XCircle,
  },
  failed: {
    label: 'Execution Failed',
    className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    Icon: AlertTriangle,
  },
  expired: {
    label: 'Expired',
    className: 'border-slate-600/40 bg-slate-700/30 text-slate-400',
    Icon: Clock,
  },
  cancelled: {
    label: 'Cancelled',
    className: 'border-slate-600/40 bg-slate-700/30 text-slate-400',
    Icon: Ban,
  },
};

export function ApprovalStatus({ status, className }) {
  const meta = STATUS_MAP[status] || STATUS_MAP.pending_approval;
  const Icon = meta.Icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium',
        meta.className,
        className
      )}
    >
      <Icon className={cn('h-3 w-3', meta.spin && 'animate-spin')} />
      {meta.label}
    </span>
  );
}

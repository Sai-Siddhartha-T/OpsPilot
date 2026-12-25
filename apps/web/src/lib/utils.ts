import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Priority, WorkItemStatus, WorkItemType } from '@opspilot/shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const STATUS_META: Record<
  WorkItemStatus,
  { label: string; color: string; dot: string; bg: string }
> = {
  backlog: {
    label: 'Backlog',
    color: 'text-slate-400',
    dot: 'bg-slate-400',
    bg: 'bg-slate-500/10 border-slate-500/20',
  },
  todo: {
    label: 'To Do',
    color: 'text-sky-400',
    dot: 'bg-sky-400',
    bg: 'bg-sky-500/10 border-sky-500/20',
  },
  in_progress: {
    label: 'In Progress',
    color: 'text-indigo-400',
    dot: 'bg-indigo-400',
    bg: 'bg-indigo-500/10 border-indigo-500/20',
  },
  in_review: {
    label: 'In Review',
    color: 'text-amber-400',
    dot: 'bg-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
  },
  done: {
    label: 'Done',
    color: 'text-emerald-400',
    dot: 'bg-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
  },
  cancelled: {
    label: 'Cancelled',
    color: 'text-slate-500',
    dot: 'bg-slate-500',
    bg: 'bg-slate-500/10 border-slate-500/15',
  },
};

export const PRIORITY_META: Record<Priority, { label: string; badge: string }> = {
  critical: { label: 'Critical', badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  high: { label: 'High', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  medium: { label: 'Medium', badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  low: { label: 'Low', badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

export const TYPE_META: Record<WorkItemType, { label: string; color: string }> = {
  epic: { label: 'Epic', color: 'text-purple-400' },
  story: { label: 'Story', color: 'text-emerald-400' },
  task: { label: 'Task', color: 'text-cyan-400' },
  bug: { label: 'Bug', color: 'text-rose-400' },
};

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

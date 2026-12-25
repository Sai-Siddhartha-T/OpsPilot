import { Card } from '@/components/ui/primitives';

export function ApprovalSummary({ actions = [] }) {
  const pending = actions.filter((a) => a.status === 'pending_approval').length;
  const executing = actions.filter((a) => a.status === 'executing').length;
  const executed = actions.filter((a) => a.status === 'executed' || a.status === 'approved').length;
  const rejected = actions.filter((a) => a.status === 'rejected' || a.status === 'failed').length;

  const stats = [
    { label: 'Pending Approval', value: pending, tone: 'text-amber-300' },
    { label: 'Executing', value: executing, tone: 'text-accent-cyan' },
    { label: 'Approved / Executed', value: executed, tone: 'text-emerald-300' },
    { label: 'Rejected / Failed', value: rejected, tone: 'text-rose-300' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map((s) => (
        <Card key={s.label} className="p-4">
          <p className="text-[11px] text-slate-400">{s.label}</p>
          <p className={`mt-1.5 font-mono text-2xl font-bold ${s.tone}`}>{s.value}</p>
        </Card>
      ))}
    </div>
  );
}

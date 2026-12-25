import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bug } from 'lucide-react';
import { api } from '@/lib/api';
import type { WorkItemDTO } from '@/lib/types';
import { cn, formatRelativeTime, PRIORITY_META, STATUS_META, TYPE_META } from '@/lib/utils';
import { Badge, Card, EmptyState, Input, Select } from '@/components/ui/primitives';

export function IssuesPage() {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const { data: itemsRes } = useQuery({
    queryKey: ['work-items'],
    queryFn: () => api.get<{ data: WorkItemDTO[] }>('/api/v1/work-items'),
  });
  const items = (itemsRes?.data ?? []).filter((item) => {
    const matchesType = typeFilter === 'all' || item.type === typeFilter;
    const matchesSearch =
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.issueKey.toLowerCase().includes(search.toLowerCase());
    return matchesType && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Bugs & Issues</h1>
          <p className="mt-1 text-sm text-slate-400">
            Cross-project index of tasks, stories, bugs, and epics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            className="w-56"
            placeholder="Filter by key or title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select className="w-36" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All types</option>
            <option value="bug">Bugs</option>
            <option value="task">Tasks</option>
            <option value="story">Stories</option>
            <option value="epic">Epics</option>
          </Select>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Bug className="h-5 w-5" />}
          title="No matching issues"
          description="Create work items from the Kanban board or adjust your search filters."
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Key</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {items.map((item) => (
                <tr key={item._id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3 font-mono text-accent-cyan">{item.issueKey}</td>
                  <td className={cn('px-4 py-3 uppercase font-medium', TYPE_META[item.type].color)}>
                    {TYPE_META[item.type].label}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-100">{item.title}</td>
                  <td className="px-4 py-3">
                    <Badge className={STATUS_META[item.status].bg}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_META[item.status].dot)} />
                      {STATUS_META[item.status].label}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge className={PRIORITY_META[item.priority].badge}>
                      {PRIORITY_META[item.priority].label}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-500">
                    {formatRelativeTime(item.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

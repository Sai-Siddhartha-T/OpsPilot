export function JarvisToolActivity({ events = [], evidence = [], replanningCount = 0 }) {
  if ((!events || events.length === 0) && (!evidence || evidence.length === 0)) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {events.map((ev, i) => (
          <span
            key={i}
            title={ev.executionId ? `Execution ${ev.executionId}` : undefined}
            className={`rounded border px-2 py-0.5 font-mono text-[12px] ${
              ev.status === 'failed' || ev.status === 'denied'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                : 'border-border-subtle bg-canvas/70 text-slate-400'
            }`}
          >
            {ev.toolName || ev.node}:{ev.status}{ev.risk ? ` · ${ev.risk}` : ''}
          </span>
        ))}
        {replanningCount > 0 && (
          <span className="rounded border border-accent-cyan/20 bg-accent-cyan/5 px-2 py-0.5 font-mono text-[12px] text-accent-cyan">
            replanned {replanningCount}×
          </span>
        )}
      </div>
      {evidence.length > 0 && (
        <div className="text-[12px] text-slate-500">
          Evidence: {evidence.map((item) => item.toolName).filter(Boolean).join(', ')}
        </div>
      )}
    </div>
  );
}

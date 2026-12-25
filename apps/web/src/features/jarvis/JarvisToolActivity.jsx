export function JarvisToolActivity({ events = [] }) {
  if (!events || events.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {events.map((ev, i) => (
        <span
          key={i}
          className="rounded border border-border-subtle bg-canvas/70 px-2 py-0.5 font-mono text-[10px] text-slate-400"
        >
          {ev.node}:{ev.status}
        </span>
      ))}
    </div>
  );
}

import { X } from 'lucide-react';

export function JarvisContextPill({ label, onDismiss }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent-cyan/25 bg-accent-cyan/10 px-2 py-0.5 font-mono text-[10px] text-accent-cyan">
      <span>{label}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-full hover:bg-accent-cyan/20 p-0.5"
          aria-label={`Dismiss ${label}`}
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </span>
  );
}

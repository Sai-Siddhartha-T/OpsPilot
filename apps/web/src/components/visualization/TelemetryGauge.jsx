import { useId } from 'react';

/**
 * Translucent crystal circular telemetry instrument with luminous SVG arc gradient.
 */
export function TelemetryGauge({
  label,
  value = 0,
  max = 100,
  unit = '',
  color = '#38BDF8',
  sublabel = '',
  size = 94,
}) {
  const gradId = useId();
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(1, value / safeMax));
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="crystal-card flex flex-col items-center justify-center rounded-xl px-2.5 py-3.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90 overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="55%" stopColor={color} />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth="4.5"
          />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ filter: `drop-shadow(0 0 6px ${color}88)` }}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-base font-semibold tabular-nums text-[#F8FAFC]">
            {value}
            {unit && <span className="text-[10px] text-[#94A3B8]">{unit}</span>}
          </span>
        </div>
      </div>
      <span className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#94A3B8]">
        {label}
      </span>
      {sublabel && (
        <span className="mt-0.5 font-mono text-[9px] tabular-nums text-[#64748B]">
          {sublabel}
        </span>
      )}
    </div>
  );
}

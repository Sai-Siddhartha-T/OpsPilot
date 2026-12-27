/**
 * Enterprise-clarity Telemetry Gauge (Vercel / Sentry inspired).
 * Crisp thick arc, bold tabular center value, readable >=12px labels.
 */
import { useId } from 'react';

export function TelemetryGauge({
  label,
  value = 0,
  max = 100,
  unit = '',
  color = '#38BDF8',
  sublabel = '',
  size = 118,
}) {
  const gradId = useId();
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(1, value / safeMax));
  const r = 38;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0F17]/90 px-3 py-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90 overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="55%" stopColor={color} />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <circle
            cx="48"
            cy="48"
            r={r}
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth="6.5"
          />
          <circle
            cx="48"
            cy="48"
            r={r}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ filter: `drop-shadow(0 0 8px ${color}66)` }}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums tracking-tight text-[#F4F7FB]">
            {value}
            {unit && <span className="ml-0.5 text-sm font-medium text-[#94A3B8]">{unit}</span>}
          </span>
        </div>
      </div>
      <span className="mt-2.5 text-[13px] font-semibold text-[#E2E8F0]">
        {label}
      </span>
      {sublabel && (
        <span className="mt-0.5 text-[12px] tabular-nums text-[#94A3B8]">
          {sublabel}
        </span>
      )}
    </div>
  );
}

/**
 * Precision SVG radial instrument for real numeric telemetry (replaces generic donut charts).
 */
export function TelemetryGauge({
  label,
  value = 0,
  max = 100,
  unit = '',
  color = '#35D7FF',
  sublabel = '',
  size = 92,
}) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(1, value / safeMax));
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="flex flex-col items-center justify-center rounded-sm border border-line-subtle bg-void/60 px-2.5 py-3">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90">
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="rgba(104, 184, 220, 0.14)"
            strokeWidth="4"
          />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="butt"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-base font-semibold text-ink-primary">
            {value}
            {unit && <span className="text-[10px] text-ink-secondary">{unit}</span>}
          </span>
        </div>
      </div>
      <span className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-ink-secondary">
        {label}
      </span>
      {sublabel && <span className="mt-0.5 font-mono text-[9px] text-ink-muted">{sublabel}</span>}
    </div>
  );
}

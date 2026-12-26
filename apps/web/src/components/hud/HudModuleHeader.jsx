/**
 * Indexed aerospace HUD header shared across flagship OpsPilot modules.
 */
export function HudModuleHeader({
  sector = 'SYS // 00',
  title,
  subtitle,
  metrics = [],
  actions = null,
}) {
  return (
    <header className="space-y-2.5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 bg-core-cyan shadow-[0_0_8px_#35D7FF]" />
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-core-cyan">
              {sector}
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink-primary">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 max-w-3xl text-xs text-ink-secondary">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="flex items-center gap-2 border border-line-subtle bg-void/80 px-2.5 py-1"
            >
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-muted">
                {m.label}
              </span>
              <span
                className="font-mono text-xs font-semibold"
                style={{ color: m.color || '#35D7FF' }}
              >
                {m.value}
              </span>
            </div>
          ))}
          {actions}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="hud-divider flex-1" />
        <span className="font-mono text-[8px] tracking-[0.24em] text-ink-muted">
          OPSPILOT.CORE
        </span>
      </div>
    </header>
  );
}

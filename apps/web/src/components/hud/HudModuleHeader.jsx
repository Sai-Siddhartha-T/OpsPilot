/**
 * Refined Obsidian Glass module header shared across OpsPilot routes.
 */
export function HudModuleHeader({
  sector = 'MODULE',
  title,
  subtitle,
  metrics = [],
  actions = null,
}) {
  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="font-mono text-[13px] font-medium uppercase tracking-[0.08em] text-ink-muted">
            {sector}
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink-primary">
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
              className="flex items-center gap-2 rounded-full border border-line-subtle bg-void/90 px-3 py-1 shadow-specular"
            >
              <span className="font-mono text-[13px] uppercase tracking-[0.06em] text-ink-muted">
                {m.label}
              </span>
              <span
                className="font-mono text-xs font-semibold tabular-nums"
                style={{ color: m.color || '#FAFAFA' }}
              >
                {m.value}
              </span>
            </div>
          ))}
          {actions}
        </div>
      </div>

      <div className="hud-divider" />
    </header>
  );
}

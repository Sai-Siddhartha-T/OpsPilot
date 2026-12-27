import { cn } from '@/lib/utils';

const TONE_CLASS = {
  cyan: '',
  crimson: 'crystal-tone-crimson',
  emerald: 'crystal-tone-emerald',
  amber: 'crystal-tone-amber',
};

/**
 * Elevated obsidian surface card (Linear / Raycast / Vercel aesthetic).
 * Layered vertical gradient, hairline border, crisp top-edge specular glint.
 */
export function CrystalCard({
  as: Tag = 'div',
  tone = 'cyan',
  interactive = false,
  className,
  children,
  ...props
}) {
  return (
    <Tag
      className={cn(
        'crystal-card rounded-xl',
        interactive && 'hover:-translate-y-0.5',
        TONE_CLASS[tone] || '',
        className
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

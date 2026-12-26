import { useCallback } from 'react';
import { cn } from '@/lib/utils';

const TONE_CLASS = {
  cyan: '',
  crimson: 'crystal-tone-crimson',
  emerald: 'crystal-tone-emerald',
  amber: 'crystal-tone-amber',
};

/**
 * Optical crystal card wrapper with zero-re-render cursor-tracked edge refraction.
 */
export function CrystalCard({
  as: Tag = 'div',
  tone = 'cyan',
  brackets = false,
  className,
  children,
  onMouseMove,
  ...props
}) {
  const handleMouseMove = useCallback(
    (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
      if (onMouseMove) onMouseMove(e);
    },
    [onMouseMove]
  );

  return (
    <Tag
      onMouseMove={handleMouseMove}
      className={cn(
        'crystal-card rounded-xl',
        TONE_CLASS[tone] || '',
        brackets && 'crystal-brackets-inner',
        className
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

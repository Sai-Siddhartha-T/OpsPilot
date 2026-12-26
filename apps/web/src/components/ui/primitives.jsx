import * as React from 'react';
import { cva } from 'class-variance-authority';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-xs font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan/40 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary:
          'bg-gradient-to-b from-accent-cyan/90 to-accent-indigo/90 text-white border border-white/15 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.22),0_4px_16px_-6px_rgba(6,182,212,0.5)] hover:brightness-110',
        cyan:
          'bg-accent-cyan/10 text-core-ice border border-accent-cyan/30 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] hover:bg-accent-cyan/18 hover:border-accent-cyan/50',
        secondary:
          'bg-surface-elevated text-ink-primary border border-line-subtle shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] hover:bg-surface-hover hover:border-line-strong',
        ghost:
          'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.05]',
        danger:
          'bg-accent-rose/10 text-rose-300 border border-accent-rose/25 hover:bg-accent-rose/20 hover:border-accent-rose/45',
      },
      size: {
        sm: 'h-7 px-2.5 text-[11px]',
        md: 'h-8 px-3.5 text-xs',
        lg: 'h-10 px-5 text-sm',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export const Button = React.forwardRef(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';

export function Card({ className, ...props }) {
  return <div className={cn('hud-panel rounded-xl p-4', className)} {...props} />;
}

export function Badge({ className, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-ink-secondary',
        className
      )}
      {...props}
    />
  );
}

export const Input = React.forwardRef(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-8 w-full rounded-md border border-line-subtle bg-canvas/80 px-3 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)] focus:border-accent-cyan/50 focus:outline-none focus:ring-2 focus:ring-accent-cyan/15 transition-colors',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[82px] w-full rounded-md border border-line-subtle bg-canvas/80 px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)] focus:border-accent-cyan/50 focus:outline-none focus:ring-2 focus:ring-accent-cyan/15 transition-colors',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'flex h-8 w-full rounded-md border border-line-subtle bg-surface-elevated px-2.5 py-1 text-xs text-ink-primary focus:border-accent-cyan/50 focus:outline-none focus:ring-2 focus:ring-accent-cyan/15 transition-colors',
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export function Modal({ open, onClose, title, description, children }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            className="hud-panel relative z-10 w-full max-w-lg rounded-xl p-5"
          >
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-line-subtle pb-3">
              <div>
                <h2 className="text-sm font-semibold text-ink-primary">{title}</h2>
                {description && <p className="mt-1 text-xs text-ink-secondary">{description}</p>}
              </div>
              <button
                onClick={onClose}
                className="rounded-md p-1 text-ink-secondary hover:bg-white/10 hover:text-ink-primary transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="hud-panel tech-grid flex flex-col items-center justify-center rounded-xl border-dashed border-line-strong px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line-subtle bg-surface-elevated text-accent-cyan shadow-specular">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-ink-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

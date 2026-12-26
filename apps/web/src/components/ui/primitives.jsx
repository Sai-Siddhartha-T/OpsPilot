import * as React from 'react';
import { cva } from 'class-variance-authority';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-xs font-medium tracking-wide transition-all duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-core-cyan/70 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary:
          'bg-core-cyan/15 text-core-ice border border-core-cyan/45 hover:bg-core-cyan/25 hover:border-core-cyan shadow-[0_0_20px_-10px_rgba(53,215,255,0.6)]',
        cyan:
          'bg-core-cyan/12 text-core-cyan border border-core-cyan/40 hover:bg-core-cyan/22 hover:border-core-cyan/70',
        secondary:
          'bg-surface-elevated text-ink-primary border border-line-subtle hover:bg-surface-hover hover:border-line-strong',
        ghost:
          'text-ink-secondary hover:text-ink-primary hover:bg-core-cyan/[0.06]',
        danger:
          'bg-core-red/12 text-core-red border border-core-red/40 hover:bg-core-red/22',
      },
      size: {
        sm: 'h-7 px-2.5 text-[11px]',
        md: 'h-8 px-3.5 text-xs',
        lg: 'h-10 px-5 text-xs uppercase tracking-[0.12em] font-mono',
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
  return <div className={cn('tech-panel rounded-md p-4', className)} {...props} />;
}

export function Badge({ className, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border border-line-subtle bg-void/80 px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider text-ink-secondary',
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
      'flex h-8 w-full rounded-sm border border-line-subtle bg-canvas/90 px-3 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted focus:border-core-cyan/60 focus:outline-none focus:ring-1 focus:ring-core-cyan/25 transition-colors',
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
      'flex min-h-[82px] w-full rounded-sm border border-line-subtle bg-canvas/90 px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted focus:border-core-cyan/60 focus:outline-none focus:ring-1 focus:ring-core-cyan/25 transition-colors',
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
      'flex h-8 w-full rounded-sm border border-line-subtle bg-canvas/95 px-2.5 py-1 text-xs text-ink-primary focus:border-core-cyan/60 focus:outline-none focus:ring-1 focus:ring-core-cyan/25',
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
            className="absolute inset-0 bg-[#020408]/80 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16 }}
            className="tech-panel tech-brackets relative z-10 w-full max-w-lg rounded-md p-5"
          >
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-line-subtle pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold tracking-wide text-ink-primary">
                  {title}
                </h2>
                {description && <p className="mt-1 text-xs text-ink-secondary">{description}</p>}
              </div>
              <button
                onClick={onClose}
                className="rounded-sm p-1 text-ink-secondary hover:bg-core-cyan/10 hover:text-ink-primary"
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
    <div className="tech-panel flex flex-col items-center justify-center rounded-md border-dashed border-line-strong px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-sm border border-core-cyan/30 bg-core-cyan/10 text-core-cyan">
        {icon}
      </div>
      <h3 className="font-display text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-ink-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

import * as React from 'react';
import { cva } from 'class-variance-authority';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/45 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary:
          'bg-gradient-to-b from-[#3B82F6] to-[#2563EB] text-white border border-blue-200/25 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.26),0_6px_18px_-8px_rgba(37,99,235,0.7)] hover:brightness-110',
        cyan:
          'bg-sky-500/12 text-sky-200 border border-sky-400/35 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] hover:bg-sky-500/20 hover:border-sky-300/55',
        secondary:
          'bg-[#1B2230] text-[#F1F5F9] border border-white/[0.11] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] hover:bg-[#232C3D] hover:border-white/[0.2]',
        outline:
          'bg-[#121722] text-[#E2E8F0] border border-white/[0.14] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] hover:bg-[#1B2230] hover:border-white/[0.26] hover:text-white',
        ghost:
          'text-[#CBD5E1] hover:text-white hover:bg-white/[0.07]',
        danger:
          'bg-rose-500/12 text-rose-200 border border-rose-400/35 hover:bg-rose-500/22 hover:border-rose-300/55',
      },
      size: {
        sm: 'h-8 px-3 text-[13px]',
        md: 'h-9 px-4 text-sm',
        lg: 'h-11 px-5 text-[15px]',
        icon: 'h-9 w-9',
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
  return <div className={cn('hud-panel rounded-xl p-5', className)} {...props} />;
}

export function Badge({ className, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-white/[0.11] bg-white/[0.05] px-2.5 py-0.5 font-mono text-[12px] font-medium tabular-nums text-[#CBD5E1]',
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
      'flex h-10 w-full rounded-lg border border-white/[0.11] bg-[#0B0F17] px-3.5 py-2 text-sm text-[#F4F7FB] placeholder:text-[#7C8B9F] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition-colors',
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
      'flex min-h-[96px] w-full rounded-lg border border-white/[0.11] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-[#F4F7FB] placeholder:text-[#7C8B9F] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition-colors',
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
      'flex h-10 w-full rounded-lg border border-white/[0.11] bg-[#131823] px-3 py-1.5 text-sm text-[#F4F7FB] focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition-colors',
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
            className="hud-panel relative z-10 w-full max-w-xl rounded-xl p-6"
          >
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-white/[0.08] pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-[#F4F7FB]">{title}</h2>
                {description && <p className="mt-1 text-sm text-[#94A3B8]">{description}</p>}
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors"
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
    <div className="hud-panel relative flex flex-col items-center justify-center rounded-xl border-dashed border-white/[0.16] px-6 py-14 text-center">
      <div aria-hidden="true" className="empty-state-art" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.1] bg-[#19202E] text-sky-400 shadow-specular">
          {icon}
        </div>
        <h3 className="text-base font-semibold text-[#F4F7FB]">{title}</h3>
        <p className="mt-1.5 max-w-md text-sm text-[#94A3B8]">{description}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

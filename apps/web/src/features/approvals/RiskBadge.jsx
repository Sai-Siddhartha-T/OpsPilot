import { Shield, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { cn } from '@/lib/utils';

const RISK_MAP = {
  low: {
    label: 'Low Risk',
    className: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
    Icon: ShieldCheck,
  },
  medium: {
    label: 'Medium Risk',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    Icon: Shield,
  },
  standard: {
    label: 'Medium Risk',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    Icon: Shield,
  },
  high: {
    label: 'High Risk',
    className: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
    Icon: ShieldAlert,
  },
  high_risk: {
    label: 'High Risk',
    className: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
    Icon: ShieldAlert,
  },
  critical: {
    label: 'Critical',
    className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    Icon: ShieldX,
  },
};

export function isHighRiskLevel(level) {
  return ['high', 'high_risk', 'critical'].includes(String(level || '').toLowerCase());
}

export function RiskBadge({ level, className }) {
  const key = String(level || 'medium').toLowerCase();
  const meta = RISK_MAP[key] || RISK_MAP.medium;
  const Icon = meta.Icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide',
        meta.className,
        className
      )}
    >
      <Icon className="h-3 w-3" />
      {meta.label}
    </span>
  );
}

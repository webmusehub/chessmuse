import type { ReactNode } from 'react';
import { CheckCircle2, Clock, AlertCircle, Info } from 'lucide-react';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-muted)]',
  primary: 'border-[var(--primary)]/40 bg-[var(--action)]/20 text-[var(--primary)]',
  success: 'border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]',
  warning: 'border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]',
  danger: 'border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]',
  info: 'border-[var(--info)]/40 bg-[var(--info)]/10 text-[var(--info)]',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className = '',
}: {
  readonly tone?: BadgeTone;
  readonly icon?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}

export function StatusIndicator({
  status,
  label,
}: {
  readonly status: 'ready' | 'pending' | 'offline' | 'info';
  readonly label: string;
}) {
  const icon =
    status === 'ready' ? (
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
    ) : status === 'pending' ? (
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
    ) : status === 'offline' ? (
      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
    ) : (
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    );

  const tone: BadgeTone =
    status === 'ready'
      ? 'success'
      : status === 'pending'
        ? 'warning'
        : status === 'offline'
          ? 'danger'
          : 'info';

  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}

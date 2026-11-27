import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly elevated?: boolean;
  readonly interactive?: boolean;
  readonly selected?: boolean;
  readonly children: ReactNode;
}

export function Card({
  elevated = false,
  interactive = false,
  selected = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-[var(--radius-lg)] border p-5 transition-colors duration-150 ${
        elevated ? 'bg-[var(--surface-raised)]' : 'bg-[var(--surface)]'
      } ${selected ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]' : 'border-[var(--border)]'} ${
        interactive ? 'hover:border-[var(--primary)]/70 hover:bg-[var(--surface-raised)]' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = '',
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <div className={`mb-3 flex flex-col gap-1 ${className}`}>{children}</div>;
}

export function CardTitle({
  id,
  className = '',
  children,
}: {
  readonly id?: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <h3 id={id} className={`text-lg font-semibold text-[var(--text)] ${className}`}>
      {children}
    </h3>
  );
}

export function CardDescription({
  className = '',
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <p className={`text-sm text-[var(--text-muted)] ${className}`}>{children}</p>;
}

export function CardContent({
  className = '',
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <div className={className}>{children}</div>;
}

export function CardFooter({
  className = '',
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <div className={`mt-4 flex items-center gap-3 ${className}`}>{children}</div>;
}

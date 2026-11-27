import Link from 'next/link';
import { Clock } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { EmptyState } from '@/components/ui/states';

export function GatePlaceholder({
  title,
  gate,
  description,
}: {
  readonly title: string;
  readonly gate: string;
  readonly description: string;
}) {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl py-6">
        <EmptyState
          icon={<Clock className="h-5 w-5" aria-hidden="true" />}
          title={`${title} · Scheduled for ${gate}`}
          description={description}
          action={
            <Link
              href="/play/local"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
            >
              Play Local 1v1 Now
            </Link>
          }
        />
      </div>
    </AppShell>
  );
}

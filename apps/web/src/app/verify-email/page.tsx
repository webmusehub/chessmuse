import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { ChessMuseLogo } from '@/components/layout/logo';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-4 py-10">
      <div className="mb-6">
        <Link href="/">
          <ChessMuseLogo />
        </Link>
      </div>
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-[var(--primary)]">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle>Check your email</CardTitle>
          <CardDescription>
            If email verification is enabled on your Supabase project, follow the confirmation link
            sent to your inbox to activate your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"
          >
            Return to Sign in
          </Link>
          <Link href="/play/local" className="text-xs text-[var(--primary)] hover:underline">
            Play Local 1v1 while you wait
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

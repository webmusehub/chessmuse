'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { ChessMuseLogo } from '@/components/layout/logo';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextPath =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/home';
  const client = getSupabaseBrowserClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!client) {
      setError(
        'Authentication is not configured yet. Configure Supabase environment variables first.',
      );
      return;
    }
    setIsSubmitting(true);
    const { error: authError } = await client.auth.signInWithPassword({ email, password });
    setIsSubmitting(false);
    if (authError) {
      setError('Invalid email or password, or account not verified.');
      return;
    }
    router.push(nextPath);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!client) {
      setError('Google OAuth requires Supabase configuration in .env.local.');
      return;
    }
    const { error: oauthError } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (oauthError) {
      setError(oauthError.message);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-4 py-10">
      <div className="mb-6">
        <Link href="/">
          <ChessMuseLogo />
        </Link>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in to ChessMuse</CardTitle>
          <CardDescription>
            Access your dashboard, handle, and upcoming online matches.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {!client ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--text)]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Supabase Auth Not Configured</p>
                <p className="mt-0.5 text-[var(--text-muted)]">
                  Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable real sign-in. You can still
                  play{' '}
                  <Link href="/play/local" className="text-[var(--primary)] underline">
                    Local 1v1
                  </Link>{' '}
                  without an account.
                </p>
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-xs text-[var(--danger)]"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input
              label="Email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Input
              label="Password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Button type="submit" isLoading={isSubmitting}>
              Sign in
            </Button>
          </form>

          <div className="relative my-1 flex items-center justify-center">
            <span className="h-px w-full bg-[var(--border)]" />
            <span className="bg-[var(--surface)] px-2 text-xs text-[var(--text-muted)]">or</span>
            <span className="h-px w-full bg-[var(--border)]" />
          </div>

          <Button variant="outline" onClick={() => void handleGoogleSignIn()}>
            Continue with Google
          </Button>

          <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-muted)]">
            <span>
              No account?{' '}
              <Link href="/register" className="font-medium text-[var(--primary)] hover:underline">
                Create one
              </Link>
            </span>
            <Badge tone="neutral">Free forever</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-sm text-[var(--text-muted)]">
          Loading sign-in…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

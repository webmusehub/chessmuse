'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { ChessMuseLogo } from '@/components/layout/logo';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function RegisterPage() {
  const router = useRouter();
  const client = getSupabaseBrowserClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!client) {
      setError('Registration requires Supabase configuration in .env.local.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setIsSubmitting(true);
    const { data, error: signUpError } = await client.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setIsSubmitting(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    if (data.session) {
      router.push('/onboarding');
    } else {
      router.push('/verify-email');
    }
  };

  const handleGoogleSignUp = async () => {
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
          <CardTitle>Create your ChessMuse account</CardTitle>
          <CardDescription>
            Free-to-play competitive chess. No payment details required.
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
              <p className="text-[var(--text-muted)]">
                Supabase credentials are not configured locally. Guest{' '}
                <Link href="/play/local" className="text-[var(--primary)] underline">
                  Local 1v1
                </Link>{' '}
                works without an account.
              </p>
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
              autoComplete="new-password"
              hint="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="submit" isLoading={isSubmitting}>
              Create account
            </Button>
          </form>

          <Button variant="outline" onClick={() => void handleGoogleSignUp()}>
            Continue with Google
          </Button>

          <p className="text-xs text-[var(--text-muted)]">
            By registering, you agree to our{' '}
            <Link href="/terms" className="text-[var(--primary)] underline">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-[var(--primary)] underline">
              Privacy Policy
            </Link>
            . Already have an account?{' '}
            <Link href="/login" className="font-medium text-[var(--primary)] hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { ChessMuseLogo } from '@/components/layout/logo';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function ForgotPasswordPage() {
  const client = getSupabaseBrowserClient();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    if (!client) {
      setError('Password recovery requires Supabase configuration.');
      return;
    }
    setIsSubmitting(true);
    const { error: resetError } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setIsSubmitting(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setStatus('If an account exists for that email, a password reset link has been sent.');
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
          <CardTitle>Forgot password</CardTitle>
          <CardDescription>Request a password recovery link via Supabase Auth.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
          {status ? <p className="text-xs text-[var(--success)]">{status}</p> : null}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input
              label="Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" isLoading={isSubmitting}>
              Send reset link
            </Button>
          </form>
          <Link href="/login" className="text-xs text-[var(--primary)] hover:underline">
            Back to Sign in
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

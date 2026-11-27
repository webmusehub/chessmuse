'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState(() =>
    getSupabaseBrowserClient()
      ? 'Completing authentication...'
      : 'Supabase is not configured. Cannot complete OAuth callback.',
  );

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      return;
    }

    void client.auth.getSession().then(({ data, error }) => {
      if (error || !data.session) {
        setMessage('Session could not be established. Please try signing in again.');
        return;
      }
      const meta = data.session.user.user_metadata as Record<string, unknown> | undefined;
      if (typeof meta?.handle === 'string' && meta.handle.length >= 3) {
        router.replace('/home');
      } else {
        router.replace('/onboarding');
      }
    });
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <CardTitle>Authentication Callback</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <Link href="/login" className="text-sm text-[var(--primary)] underline">
          Go to Sign in
        </Link>
      </Card>
    </div>
  );
}

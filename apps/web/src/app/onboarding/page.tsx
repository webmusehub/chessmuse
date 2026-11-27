'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

const HANDLE_REGEX = /^[a-z0-9_]{3,24}$/;

export default function OnboardingPage() {
  const router = useRouter();
  const { isConfigured, isLoading, user, saveOnboardingProfile } = useAuth();
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = handle.trim().toLowerCase();
    if (!HANDLE_REGEX.test(normalized)) {
      setError('Handle must be 3–24 lowercase letters, digits, or underscores.');
      return;
    }
    const cleanName = displayName.trim() || normalized;
    setIsSaving(true);
    const res = await saveOnboardingProfile({ handle: normalized, displayName: cleanName });
    setIsSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    router.push('/home');
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-lg py-6">
        {!isConfigured || (!isLoading && !user) ? (
          <EmptyState
            title="Sign in required for onboarding"
            description="Username selection and player profile onboarding require an authenticated Supabase session."
            action={
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-4 py-2 text-sm font-medium text-[var(--on-action)]"
              >
                Go to Sign in
              </Link>
            }
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Choose your ChessMuse handle</CardTitle>
              <CardDescription>
                Your public handle identifies you in matches and leaderboards.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {error ? (
                <p role="alert" className="mb-3 text-xs text-[var(--danger)]">
                  {error}
                </p>
              ) : null}
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <Input
                  label="Handle"
                  required
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="knight_player"
                  hint="3–24 lowercase letters, numbers, or underscores"
                />
                <Input
                  label="Display name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional public display name"
                />
                <Button type="submit" isLoading={isSaving}>
                  Save profile &amp; continue
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

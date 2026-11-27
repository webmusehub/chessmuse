import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function PrivacyPage() {
  return (
    <AppShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Privacy Policy</h1>
          <Badge tone="warning">Legal Review Required Before Public Launch</Badge>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>1. Minimal Data Collection</CardTitle>
            <CardDescription>
              ChessMuse collects only the minimum data needed to operate authenticated online
              matches: email address (managed by Supabase Auth), public handle, optional display
              name/bio, and match/rating records. Local 1v1 and AI Bot games stay on your device.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Public vs Private Information</CardTitle>
            <CardDescription>
              Your email address, authentication identifiers, private friend-room tokens, and
              moderation reports are never exposed on public profiles or leaderboards.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Account Deletion &amp; Data Retention</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-[var(--text-muted)]">
            When an account deletion request is processed, authentication credentials and profile
            identifiers are anonymized while historical match integrity records are retained in
            anonymized form per platform policy. Contact the project administrator via{' '}
            <a href="/help" className="text-[var(--primary)] underline">
              Help &amp; Support
            </a>{' '}
            for deletion or data-export requests.
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

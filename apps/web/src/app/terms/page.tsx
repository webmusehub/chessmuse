import Link from 'next/link';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function TermsPage() {
  return (
    <AppShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
            Terms of Service &amp; Fair Play
          </h1>
          <Badge tone="warning">Legal Review Required Before Public Launch</Badge>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>1. Free-to-Play Service</CardTitle>
            <CardDescription>
              ChessMuse is 100% free to play. There are no subscriptions, paid tiers, entry fees,
              cash wallets, or real-money wagering features.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Fair-Play Policy</CardTitle>
            <CardDescription>
              Using chess engines, tablebases, external assistance, rating manipulation (sandbagging
              or boosting), or deliberate game abandonment in online human matches is prohibited.
              Suspected violations are reviewed by human moderators based on recorded evidence; no
              player is banned automatically solely from automated heuristics.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Community Guidelines</CardTitle>
            <CardDescription>
              Choose respectful handles and profile bios. Harassment, abusive behaviour, or
              impersonation may result in warnings, temporary online suspensions, or permanent
              account bans.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>4. Open-Source Engine Notice (GPL-3.0)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-[var(--text-muted)]">
            The browser AI opponent uses Stockfish 19 WASM licensed under the GNU General Public
            License v3.0. License text is served at{' '}
            <a href="/engine/Copying.txt" className="text-[var(--primary)] underline">
              /engine/Copying.txt
            </a>
            , and full source correspondence is documented in{' '}
            <Link href="/help" className="text-[var(--primary)] underline">
              Help &amp; Notices
            </Link>
            .
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

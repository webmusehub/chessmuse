import Link from 'next/link';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function HelpPage() {
  return (
    <AppShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
          Help, Rules &amp; Support
        </h1>

        <Card>
          <CardHeader>
            <CardTitle>Standard Chess Rules &amp; Draws</CardTitle>
            <CardDescription>
              ChessMuse enforces FIDE-style standard chess: castling, en passant, all four
              promotions, checkmate, stalemate, dead-position adjudication, claimable
              threefold/50-move draws, and automatic fivefold/75-move draws.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Online Clocks, Reconnection &amp; Reporting</CardTitle>
            <CardDescription>
              Online matches use authoritative server clocks. Disconnecting does not pause your
              clock; refreshing restores your latest committed board state. You can report suspected
              fair-play or conduct violations from any player profile or completed match replay
              page.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account Support, Deletion &amp; Policies</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-[var(--text-muted)]">
            All player features are free (₹0). Review our{' '}
            <Link href="/privacy" className="text-[var(--primary)] underline">
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link href="/terms" className="text-[var(--primary)] underline">
              Terms of Service &amp; Fair Play
            </Link>
            . For appeal or account deletion inquiries during the controlled beta, contact the
            project maintainer through the official repository channel.
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

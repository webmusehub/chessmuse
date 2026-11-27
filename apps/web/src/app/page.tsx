import Link from 'next/link';
import {
  Swords,
  Cpu,
  Users,
  UserPlus,
  ShieldCheck,
  Clock,
  Scale,
  ArrowRight,
  HelpCircle,
} from 'lucide-react';
import { TIME_CONTROL_PRESETS } from '@chessmuse/contracts';
import { ChessMuseLogo } from '@/components/layout/logo';
import { HeroBoardPreview } from '@/components/landing/hero-board-preview';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const FAQ_ITEMS = [
  {
    q: 'Is ChessMuse really free?',
    a: 'Yes. Core gameplay, local 1v1, browser AI (G2), online matchmaking (G3), and ratings (G4) are 100% free with ₹0 player paywalls, subscriptions, or wagering.',
  },
  {
    q: 'What is playable right now in Gate G1?',
    a: 'Same-device Local 1v1 chess (/play/local) with full standard rules, Bullet/Blitz/Rapid/Untimed clocks, promotion, draw claims, PGN export, and theme settings.',
  },
  {
    q: 'Do I need an account for local chess?',
    a: 'No. Guests can play Local 1v1 without signing in. Accounts are required for online matchmaking, friend invitations, and competitive ratings.',
  },
  {
    q: 'How are online chess rules and clocks enforced?',
    a: 'Online games (coming in Gate G3) are validated exclusively on our authoritative server with monotonic clocks—never trusting client board state or timers.',
  },
];

export default function LandingPage() {
  const presets = Object.values(TIME_CONTROL_PRESETS);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text)]">
      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" aria-label="ChessMuse home">
            <ChessMuseLogo />
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-6 md:flex">
            <Link
              href="/play/local"
              className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Play Local
            </Link>
            <Link
              href="/home"
              className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Dashboard
            </Link>
            <Link
              href="/leaderboards"
              className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Leaderboards
            </Link>
            <Link
              href="/help"
              className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Help
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] bg-[var(--action)] px-3.5 py-2 text-sm font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"
            >
              Register
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-16 px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
        {/* Hero */}
        <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-6">
            <Badge tone="primary" className="w-fit">
              Pre-MVP · Gate G1 Active · 100% Free-to-Play
            </Badge>
            <h1 className="text-4xl leading-tight font-bold tracking-tight text-[var(--text)] sm:text-5xl">
              Play. Learn. Compete. Free.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
              ChessMuse is an original, competitive standard-chess platform built for fair play,
              clean ergonomics, and zero paywalls. Start a local 1v1 match right now—no account
              required.
            </p>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/play/local"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[var(--radius-md)] bg-[var(--action)] px-6 py-3 text-base font-semibold text-[var(--on-action)] hover:bg-[var(--action-hover)]"
              >
                <Users className="h-5 w-5" aria-hidden="true" />
                <span>Play Local 1v1</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/play/online"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--control-border)] bg-[var(--surface)] px-5 py-3 text-base font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
              >
                <Swords className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <span>Play Online (G3)</span>
              </Link>
            </div>

            <div className="flex flex-wrap gap-3 text-sm">
              <Link
                href="/play/bot"
                className="inline-flex items-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--primary)]"
              >
                <Cpu className="h-4 w-4" aria-hidden="true" />
                <span>Play Against AI (G2)</span>
              </Link>
              <span className="text-[var(--border)]" aria-hidden="true">
                ·
              </span>
              <Link
                href="/play/friend"
                className="inline-flex items-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--primary)]"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Play with Friends (G4)</span>
              </Link>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[520px] lg:col-span-6">
            <HeroBoardPreview />
          </div>
        </section>

        {/* Game Modes Overview */}
        <section aria-labelledby="modes-heading" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h2 id="modes-heading" className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
              Four Ways to Play
            </h2>
            <p className="text-sm text-[var(--text-muted)] sm:text-base">
              Honest rollout by development gate—only completed modes are marked live.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card interactive>
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <Users className="h-5 w-5 text-[var(--success)]" aria-hidden="true" />
                  <Badge tone="success">Live in G1</Badge>
                </div>
                <CardTitle>Local Multiplayer</CardTitle>
                <CardDescription>
                  Same-device 1v1 with Bullet, Blitz, Rapid, or Untimed clocks, undo, and PGN
                  export.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/local"
                  className="inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] hover:underline"
                >
                  <span>Start local game</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <Cpu className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="warning">Gate G2</Badge>
                </div>
                <CardTitle>Play Against AI</CardTitle>
                <CardDescription>
                  Clearly labelled browser Stockfish WASM opponents running locally in a Web Worker.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/bot"
                  className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  View Gate G2 status
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <Swords className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="warning">Gate G3</Badge>
                </div>
                <CardTitle>Online Matchmaking</CardTitle>
                <CardDescription>
                  Server-authoritative 1v1 human matchmaking with monotonic clocks and reconnects.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/online"
                  className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  View Gate G3 status
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <UserPlus className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                  <Badge tone="warning">Gate G4</Badge>
                </div>
                <CardTitle>Play with Friends</CardTitle>
                <CardDescription>
                  Expiring private room invitations for casual human matches with mutual rematch.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/play/friend"
                  className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  View Gate G4 status
                </Link>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Platform Features & Competitive Chess */}
        <section
          aria-labelledby="features-heading"
          className="grid grid-cols-1 gap-6 lg:grid-cols-3"
        >
          <Card>
            <CardHeader>
              <Scale className="mb-2 h-6 w-6 text-[var(--primary)]" aria-hidden="true" />
              <CardTitle id="features-heading">Complete Standard Chess</CardTitle>
              <CardDescription>
                Castling, en passant, all four promotions, stalemate, dead-position adjudication,
                threefold/50-move claims, and fivefold/75-move draws.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <Clock className="mb-2 h-6 w-6 text-[var(--primary)]" aria-hidden="true" />
              <CardTitle>Competitive Time Controls</CardTitle>
              <CardDescription>
                Standardized across local and online modes:{' '}
                {presets.map((p) => `${p.label} (${p.category})`).join(', ')}.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 h-6 w-6 text-[var(--success)]" aria-hidden="true" />
              <CardTitle>100% Free-to-Play Promise</CardTitle>
              <CardDescription>
                Zero subscriptions, zero paywalls, zero cash wagering, and zero fabricated user
                counts or rankings.
              </CardDescription>
            </CardHeader>
          </Card>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq-heading" className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="faq-heading" className="text-2xl font-bold text-[var(--text)]">
              Frequently Asked Questions
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {FAQ_ITEMS.map((item) => (
              <Card key={item.q}>
                <CardHeader>
                  <CardTitle className="text-base">{item.q}</CardTitle>
                  <CardDescription>{item.a}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1">
            <ChessMuseLogo size={22} />
            <p className="text-xs text-[var(--text-muted)]">
              Pre-MVP development build · Free-to-play standard chess.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-sm text-[var(--text-muted)]">
            <Link href="/help" className="hover:text-[var(--text)]">
              Help
            </Link>
            <Link href="/privacy" className="hover:text-[var(--text)]">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--text)]">
              Terms
            </Link>
            <Link href="/settings" className="hover:text-[var(--text)]">
              Settings
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Swords,
  Cpu,
  Users,
  UserPlus,
  History,
  Trophy,
  Settings,
  HelpCircle,
  LogIn,
  LogOut,
} from 'lucide-react';
import { ChessMuseLogo } from './logo';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { useAuth } from '@/lib/auth';

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: typeof Home;
  readonly badge?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: '/home', label: 'Dashboard', icon: Home },
  { href: '/play/local', label: 'Local 1v1', icon: Users },
  { href: '/play/online', label: 'Play Online', icon: Swords },
  { href: '/play/friend', label: 'Play Friend', icon: UserPlus },
  { href: '/play/bot', label: 'Play AI', icon: Cpu },
  { href: '/history', label: 'History', icon: History },
  { href: '/leaderboards', label: 'Leaderboards', icon: Trophy },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/help', label: 'Help', icon: HelpCircle },
];

export function AppShell({
  children,
  suppressBottomNav = false,
}: {
  readonly children: React.ReactNode;
  readonly suppressBottomNav?: boolean;
}) {
  const pathname = usePathname();
  const { user, onboardingProfile, signOut } = useAuth();
  const displayHandle = onboardingProfile?.handle || user?.email?.split('@')[0] || 'Guest';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--text)] lg:flex-row">
      {/* Desktop sidebar (220-240px) */}
      <aside
        aria-label="Primary sidebar"
        className="hidden w-60 shrink-0 flex-col justify-between border-r border-[var(--border)] bg-[var(--surface)] p-4 lg:flex"
      >
        <div className="flex flex-col gap-6">
          <Link href="/" className="px-2 py-1">
            <ChessMuseLogo />
          </Link>

          <nav className="flex flex-col gap-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[44px] items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="rounded bg-[var(--surface-raised)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[var(--border)] pt-4">
          {user ? (
            <div className="flex flex-col gap-3">
              <Link
                href={`/profile/${encodeURIComponent(displayHandle)}`}
                className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-1 py-1 hover:bg-[var(--surface-raised)]"
              >
                <Avatar name={displayHandle} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--text)]">{displayHandle}</p>
                  <p className="text-xs text-[var(--text-muted)]">View profile</p>
                </div>
              </Link>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                href="/login"
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--action)] px-3 py-2 text-sm font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Sign in</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--control-border)] px-3 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-raised)]"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet Header */}
      <header className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3 lg:hidden">
        <Link href="/">
          <ChessMuseLogo size={24} />
        </Link>
        <div className="flex items-center gap-2">
          {user ? (
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-[36px] items-center rounded-[var(--radius-sm)] bg-[var(--action)] px-3 py-1.5 text-xs font-medium text-[var(--on-action)]"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className={`min-w-0 flex-1 ${suppressBottomNav ? 'pb-6' : 'pb-20 lg:pb-6'}`}>
        <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Bottom Navigation (suppressed during live matches) */}
      {!suppressBottomNav ? (
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 lg:hidden"
        >
          {[
            { href: '/home', label: 'Home', icon: Home },
            { href: '/play/local', label: 'Local', icon: Users },
            { href: '/leaderboards', label: 'Ranks', icon: Trophy },
            { href: '/settings', label: 'Settings', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[44px] min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] px-2 text-[11px] font-medium ${
                  active ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

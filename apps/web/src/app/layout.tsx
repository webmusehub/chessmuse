import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PreferencesProvider } from '@/lib/preferences';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/ui/toast';
import './globals.css';

export const metadata: Metadata = {
  title: 'ChessMuse — Play. Learn. Compete. Free.',
  description:
    'ChessMuse is a free-to-play competitive chess web platform under active development.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-theme="dark">
      <body className="min-h-screen antialiased">
        <PreferencesProvider>
          <AuthProvider>
            <ToastProvider>{children}</ToastProvider>
          </AuthProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}

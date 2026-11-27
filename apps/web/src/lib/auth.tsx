'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseBrowserClient, isSupabaseConfigured } from './supabase';
import { disconnectAuthenticatedSocket } from './socket';

export interface PlayerOnboardingProfile {
  readonly handle: string;
  readonly displayName: string;
}

interface AuthContextValue {
  readonly isConfigured: boolean;
  readonly isLoading: boolean;
  readonly session: Session | null;
  readonly user: User | null;
  readonly onboardingProfile: PlayerOnboardingProfile | null;
  readonly signOut: () => Promise<void>;
  readonly saveOnboardingProfile: (
    profile: PlayerOnboardingProfile,
  ) => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      return;
    }

    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setIsLoading(false);
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const user = session?.user ?? null;

  const onboardingProfile = useMemo<PlayerOnboardingProfile | null>(() => {
    if (!user) return null;
    const metadata = user.user_metadata as Record<string, unknown> | undefined;
    const handle = typeof metadata?.handle === 'string' ? metadata.handle : '';
    const displayName = typeof metadata?.display_name === 'string' ? metadata.display_name : '';
    if (!handle) return null;
    return {
      handle,
      displayName: displayName || handle,
    };
  }, [user]);

  const signOut = useCallback(async () => {
    disconnectAuthenticatedSocket();
    const client = getSupabaseBrowserClient();
    if (!client) return;
    await client.auth.signOut();
    setSession(null);
  }, []);

  const saveOnboardingProfile = useCallback(
    async (profile: PlayerOnboardingProfile): Promise<{ error: string | null }> => {
      const client = getSupabaseBrowserClient();
      if (!client || !user) {
        return { error: 'Authentication service is not configured or session expired.' };
      }
      const { error } = await client.auth.updateUser({
        data: {
          handle: profile.handle,
          display_name: profile.displayName,
        },
      });
      if (error) {
        return { error: error.message };
      }
      return { error: null };
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isConfigured: isSupabaseConfigured,
      isLoading,
      session,
      user,
      onboardingProfile,
      signOut,
      saveOnboardingProfile,
    }),
    [isLoading, onboardingProfile, saveOnboardingProfile, session, signOut, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

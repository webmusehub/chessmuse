import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameRepository, PlayerProfileRecord } from '../../infrastructure/repository.js';
import type { ServerEnv } from '../../config/env.js';

export interface TokenVerifier {
  verifyToken(token: string): Promise<PlayerProfileRecord | null>;
  invalidatePlayer?(playerId: string): void;
}

interface CachedAuthEntry {
  readonly profile: PlayerProfileRecord;
  readonly expiresAtMs: number;
}

const TOKEN_CACHE_TTL_MS = 30_000;
const TOKEN_CACHE_MAX_ENTRIES = 500;

function extractJwtExpiryMs(token: string): number {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return Date.now() + TOKEN_CACHE_TTL_MS;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      exp?: number;
    };
    if (typeof payload.exp === 'number') {
      return Math.min(payload.exp * 1000, Date.now() + TOKEN_CACHE_TTL_MS);
    }
  } catch {
    // Ignore malformed JWT payload; Supabase getUser will validate it.
  }
  return Date.now() + TOKEN_CACHE_TTL_MS;
}

/**
 * Production Supabase JWT verifier: verifies token via Supabase Auth (`getUser`)
 * and resolves/bootstraps the player's profile in `GameRepository`.
 * Caches verified profiles briefly by SHA-256 token hash to avoid redundant remote Auth RTTs.
 * Fails closed when Supabase credentials are not configured.
 */
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly supabase: SupabaseClient | null;
  private readonly repo: GameRepository;
  private readonly cache = new Map<string, CachedAuthEntry>();

  constructor(env: ServerEnv, repo: GameRepository) {
    this.repo = repo;
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      this.supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      this.supabase = null;
    }
  }

  get isConfigured(): boolean {
    return this.supabase !== null;
  }

  invalidatePlayer(playerId: string): void {
    for (const [key, entry] of this.cache.entries()) {
      if (entry.profile.id === playerId) {
        this.cache.delete(key);
      }
    }
  }

  async verifyToken(token: string): Promise<PlayerProfileRecord | null> {
    if (!this.supabase || !token || token.length < 10) {
      return null;
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const cached = this.cache.get(tokenHash);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.profile;
    }
    if (cached) {
      this.cache.delete(tokenHash);
    }

    const { data, error } = await this.supabase.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    const meta = data.user.user_metadata as Record<string, unknown> | undefined;
    const rawHandle =
      typeof meta?.handle === 'string'
        ? meta.handle
        : (data.user.email?.split('@')[0] ?? `player_${data.user.id.slice(0, 8)}`);
    const displayName =
      typeof meta?.display_name === 'string' && meta.display_name.trim().length > 0
        ? meta.display_name.trim()
        : rawHandle;

    const profile = await this.repo.getOrCreateProfileByAuth({
      authUserId: data.user.id,
      handleHint: rawHandle,
      displayName,
    });

    if (!profile || profile.status !== 'active') {
      return null;
    }
    const suspended = await this.repo.isPlayerSuspended(profile.id);
    if (suspended) {
      return null;
    }

    if (this.cache.size >= TOKEN_CACHE_MAX_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(tokenHash, {
      profile,
      expiresAtMs: extractJwtExpiryMs(token),
    });

    return profile;
  }
}

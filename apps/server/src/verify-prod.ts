import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { io as ioClient } from 'socket.io-client';
import { loadServerEnv } from './config/env.js';
import { PostgresAdminRepository } from './infrastructure/admin-repository.js';
import { PostgresGameRepository } from './infrastructure/repository.js';

const BACKEND = 'https://chessmuse-server.onrender.com';

async function api<T = Record<string, unknown>>(
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BACKEND}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as T };
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore
  }
  const env = loadServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.DATABASE_URL) {
    throw new Error('Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or DATABASE_URL');
  }
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const gameRepo = new PostgresGameRepository(env.DATABASE_URL);
  const adminRepo = new PostgresAdminRepository(gameRepo.getPool());
  const tag = Date.now().toString(36);
  const uids: string[] = [];

  try {
    const users: Array<{ id: string; token: string }> = [];
    for (let i = 0; i < 2; i += 1) {
      const email = `prod_e2e_${tag}_${i}@chessmuse.test`;
      const password = `ProdE2E_${tag}_${i}!`;
      const { data: c, error: ce } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { handle: `pe2e_${tag}_${i}` },
      });
      if (ce || !c.user) throw new Error(ce?.message || 'createUser failed');
      uids.push(c.user.id);
      const { data: s, error: se } = await admin.auth.signInWithPassword({ email, password });
      if (se || !s.session) throw new Error(se?.message || 'signIn failed');
      users.push({ id: c.user.id, token: s.session.access_token });
    }

    // 1. /api/v1/me + RBAC player denial
    const me0 = await api<{ player: { id: string; handle: string } }>('/api/v1/me', {
      token: users[0]!.token,
    });
    if (me0.status !== 200) throw new Error(`/me failed: ${me0.status}`);
    const denied = await api('/api/v1/admin/overview', { token: users[0]!.token });
    if (denied.status !== 403) {
      throw new Error(`Expected 403 for player on /admin/overview, got ${denied.status}`);
    }
    console.log('[prod-api] Auth & RBAC player denial (403) OK');

    // 2. Private invitation create -> get -> redeem -> resign -> replay -> PGN -> history -> profile -> leaderboard
    const inv = await api<{ token: string }>('/api/v1/invitations', {
      method: 'POST',
      token: users[0]!.token,
      body: { presetId: 'rapid_10_0', colorPreference: 'white' },
    });
    if (inv.status !== 201) throw new Error(`Create invite failed: ${inv.status}`);

    const meta = await api(`/api/v1/invitations/${inv.data.token}`);
    if (meta.status !== 200) throw new Error(`Get invite failed: ${meta.status}`);

    const redeem = await api<{
      snapshot: { gameId: string; clockAnchorMs: number | null; serverTimeMs: number };
    }>(`/api/v1/invitations/${inv.data.token}/redeem`, {
      method: 'POST',
      token: users[1]!.token,
    });
    if (redeem.status !== 201) throw new Error(`Redeem invite failed: ${redeem.status}`);
    const gameId = redeem.data.snapshot.gameId;
    const anchorWait =
      redeem.data.snapshot.clockAnchorMs !== null
        ? Math.max(0, redeem.data.snapshot.clockAnchorMs - redeem.data.snapshot.serverTimeMs + 200)
        : 0;
    if (anchorWait > 0) await new Promise((r) => setTimeout(r, anchorWait));

    // Connect Socket.IO for user 1 and resign private game
    const s1 = ioClient(BACKEND, { auth: { token: users[1]!.token }, transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      s1.once('server:ready', () => resolve());
      s1.once('connect_error', reject);
    });
    const resignAck = await new Promise<{ ok: boolean; message?: string }>((resolve) =>
      s1.emit(
        'game:resign',
        { gameId, commandId: randomUUID(), expectedVersion: 0 },
        (ack: { ok: boolean; message?: string }) => resolve(ack),
      ),
    );
    if (!resignAck.ok) throw new Error(`Resign failed: ${resignAck.message}`);
    s1.disconnect();

    const replay = await api(`/api/v1/games/${gameId}/replay`, { token: users[0]!.token });
    if (replay.status !== 200) throw new Error(`Replay failed: ${replay.status}`);
    const pgn = await api(`/api/v1/games/${gameId}/pgn`, { token: users[0]!.token });
    if (pgn.status !== 200) throw new Error(`PGN failed: ${pgn.status}`);
    const hist = await api<{ total: number }>('/api/v1/history', { token: users[0]!.token });
    if (hist.status !== 200 || hist.data.total < 1) {
      throw new Error(`History failed: ${hist.status}`);
    }
    const prof = await api(`/api/v1/profiles/${me0.data.player.handle}`);
    if (prof.status !== 200) throw new Error(`Profile failed: ${prof.status}`);
    const lb = await api('/api/v1/leaderboards?category=blitz');
    if (lb.status !== 200) throw new Error(`Leaderboard failed: ${lb.status}`);
    console.log(
      '[prod-api] Invitations, WSS resign, replay, PGN, history, profile, leaderboard OK',
    );

    // 3. Verify DB-16: runtime role chess_backend cannot self-grant staff_roles
    let roleDenied = false;
    try {
      await adminRepo.grantStaffRole(me0.data.player.id, 'admin', me0.data.player.id);
    } catch {
      roleDenied = true;
    }
    if (!roleDenied) {
      throw new Error('SECURITY_FAILURE: runtime role was able to insert into staff_roles');
    }
    console.log('[prod-api] DB-16 runtime staff_roles escalation denied OK');
  } finally {
    await Promise.all(uids.map((uid) => admin.auth.admin.deleteUser(uid).catch(() => {})));
    await gameRepo.close();
  }
}

void main().catch((err) => {
  console.error('[prod-api] FAILED:', err);
  process.exit(1);
});

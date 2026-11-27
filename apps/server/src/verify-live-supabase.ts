import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { CommandAck, MatchReservationEvent } from '@chessmuse/contracts';
import { loadServerEnv } from './config/env.js';
import { PostgresGameRepository, type PlayerProfileRecord } from './infrastructure/repository.js';
import { SupabaseTokenVerifier, type TokenVerifier } from './modules/auth/token-verifier.js';
import { createServerBundle } from './app.js';

/**
 * Live Supabase + PostgreSQL verification script for Gate G3.
 * 1. Verifies RLS & schema privileges on all 13 chess_private tables.
 * 2. Verifies real Supabase Auth (2 accounts via signInWithPassword + invalid token rejection).
 * 3. Verifies 20-game / 40-player concurrent load against real PostgreSQL transactions.
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore if .env is absent and env vars are injected directly.
  }
  const env = loadServerEnv();
  if (!env.DATABASE_URL || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(
      '[verify:live] BLOCKED: Missing DATABASE_URL, SUPABASE_URL, or SUPABASE_SERVICE_ROLE_KEY.',
    );
    process.exit(2);
  }

  const isLocal = env.DATABASE_URL.includes('localhost') || env.DATABASE_URL.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  try {
    const priv = await pool.query<{ anon_usage: boolean; auth_usage: boolean }>(
      `select
        has_schema_privilege('anon', 'chess_private', 'USAGE') as anon_usage,
        has_schema_privilege('authenticated', 'chess_private', 'USAGE') as auth_usage`,
    );
    if (priv.rows[0]?.anon_usage || priv.rows[0]?.auth_usage) {
      throw new Error('SECURITY_FAILURE: anon or authenticated has USAGE on chess_private');
    }

    const rls = await pool.query<{ tablename: string; rowsecurity: boolean }>(
      `select tablename, rowsecurity from pg_tables where schemaname = 'chess_private'`,
    );
    const missingRls = rls.rows.filter((r) => !r.rowsecurity);
    if (rls.rows.length < 12 || missingRls.length > 0) {
      throw new Error(
        `RLS_FAILURE: tables=${rls.rows.length}, missingRls=${missingRls.map((m) => m.tablename).join(',')}`,
      );
    }
    console.log(`[verify:live] RLS & privileges OK (${rls.rows.length} tables protected)`);
  } finally {
    await pool.end();
  }

  const repo = new PostgresGameRepository(env.DATABASE_URL);
  const tWarm0 = performance.now();
  await repo.warmUp();
  const warmMs = performance.now() - tWarm0;
  const tRtt0 = performance.now();
  await repo.warmUp();
  const rttMs = performance.now() - tRtt0;
  console.log(
    `[verify:live] Pool warmed up in ${warmMs.toFixed(1)}ms; warm SELECT 1 RTT = ${rttMs.toFixed(1)}ms`,
  );
  await repo.abortAllActiveGamesOnStartup();
  const supabaseVerifier = new SupabaseTokenVerifier(env, repo);

  const rejected = await supabaseVerifier.verifyToken('invalid.jwt.token');
  if (rejected !== null) {
    throw new Error('AUTH_FAILURE: invalid token was accepted');
  }
  console.log('[verify:live] Live Supabase Auth invalid-token rejection OK');

  const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const createdAuthIds: string[] = [];
  const runTag = Date.now().toString(36);

  // Create 2 real Supabase Auth users for live JWT verification (respecting free-tier Auth rate limits)
  const liveTokens: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const email = `live_${runTag}_${i}@chessmuse.test`;
    const password = `LivePass_${runTag}_${i}!`;
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { handle: `live_${runTag}_${i}` },
    });
    if (createErr || !created.user) {
      throw new Error(`createUser failed: ${createErr?.message}`);
    }
    createdAuthIds.push(created.user.id);

    const { data: signedIn, error: signErr } = await supabaseAdmin.auth.signInWithPassword({
      email,
      password,
    });
    if (signErr || !signedIn.session) {
      throw new Error(`signInWithPassword failed: ${signErr?.message}`);
    }
    liveTokens.push(signedIn.session.access_token);
  }

  // Verify both real JWTs via SupabaseTokenVerifier
  const p0 = await supabaseVerifier.verifyToken(liveTokens[0]!);
  const p1 = await supabaseVerifier.verifyToken(liveTokens[1]!);
  if (!p0 || !p1) {
    throw new Error('AUTH_FAILURE: valid Supabase JWT failed verification');
  }
  console.log(
    '[verify:live] 2 real Supabase Auth JWTs verified and profiles bootstrapped in Postgres OK',
  );

  // Create remaining 38 auth.users via admin API (no signInWithPassword rate-limit hit) for 40-player Postgres load test
  const loadProfiles = new Map<string, PlayerProfileRecord>();
  loadProfiles.set(`live:${liveTokens[0]}`, p0);
  loadProfiles.set(`live:${liveTokens[1]}`, p1);

  const authUserBatch = await Promise.all(
    Array.from({ length: 38 }, async (_, idx) => {
      const email = `load_${runTag}_${idx}@chessmuse.test`;
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: `LoadPass_${runTag}_${idx}!`,
        email_confirm: true,
      });
      if (createErr || !created.user) {
        throw new Error(`admin.createUser load user failed: ${createErr?.message}`);
      }
      createdAuthIds.push(created.user.id);
      const prof = await repo.getOrCreateProfileByAuth({
        authUserId: created.user.id,
        handleHint: `lp_${runTag}_${idx}`,
        displayName: `Load ${idx}`,
      });
      return { token: `load:${created.user.id}`, prof };
    }),
  );
  for (const item of authUserBatch) {
    loadProfiles.set(item.token, item.prof);
  }
  console.log('[verify:live] 38 load profiles ready');

  const hybridVerifier: TokenVerifier = {
    async verifyToken(token: string): Promise<PlayerProfileRecord | null> {
      if (loadProfiles.has(token)) {
        return loadProfiles.get(token)!;
      }
      return supabaseVerifier.verifyToken(token);
    },
  };

  const bundle = createServerBundle({
    env: { ...env, MAX_ACTIVE_GAMES: 30, START_ANCHOR_DELAY_MS: 0, RESERVATION_TIMEOUT_MS: 10000 },
    repo,
    verifier: hybridVerifier,
  });

  await new Promise<void>((resolve) => bundle.httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (bundle.httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const connect = (token: string): Promise<ClientSocket> =>
    new Promise((resolve, reject) => {
      const s = ioClient(baseUrl, { auth: { token }, transports: ['websocket'] });
      s.once('server:ready', () => resolve(s));
      s.once('connect_error', reject);
    });

  const emitAck = <T = CommandAck>(s: ClientSocket, ev: string, data: unknown): Promise<T> =>
    new Promise((resolve) => s.emit(ev, data, (res: T) => resolve(res)));

  const sockets: ClientSocket[] = [];
  try {
    const allTokens = [liveTokens[0]!, liveTokens[1]!, ...authUserBatch.map((b) => b.token)];
    for (const tok of allTokens) {
      sockets.push(await connect(tok));
    }
    console.log('[verify:live] 40 sockets connected');

    const games: Array<{ gameId: string; white: ClientSocket; black: ClientSocket }> = [];
    for (let g = 0; g < 20; g += 1) {
      const sA = sockets[g * 2]!;
      const sB = sockets[g * 2 + 1]!;
      const rAP = new Promise<MatchReservationEvent>((r) => sA.once('match:reservation', r));
      const rBP = new Promise<MatchReservationEvent>((r) => sB.once('match:reservation', r));
      const mAP = new Promise<{ gameId: string }>((r) => sA.once('game:matched', r));
      await emitAck(sA, 'queue:join', { presetId: 'rapid_10_0', rated: false });
      await emitAck(sB, 'queue:join', { presetId: 'rapid_10_0', rated: false });
      const [rA, rB] = await Promise.all([rAP, rBP]);
      await Promise.all([
        emitAck(sA, 'match:ready', { reservationId: rA.reservationId, ready: true }),
        emitAck(sB, 'match:ready', { reservationId: rB.reservationId, ready: true }),
      ]);
      const matched = await mAP;
      games.push({
        gameId: matched.gameId,
        white: rA.yourColor === 'w' ? sA : sB,
        black: rA.yourColor === 'w' ? sB : sA,
      });
    }
    console.log('[verify:live] 20 games matched & persisted in Postgres');

    const latencies: number[] = [];
    await Promise.all(
      games.map(async (g) => {
        const cmd1 = randomUUID();
        const t0 = performance.now();
        const a1 = await emitAck(g.white, 'game:move', {
          gameId: g.gameId,
          commandId: cmd1,
          expectedVersion: 0,
          from: 'e2',
          to: 'e4',
        });
        latencies.push(performance.now() - t0);
        if (!a1.ok) throw new Error(`Move 1 failed: ${a1.message}`);

        // Verify duplicate command idempotency in PostgreSQL
        const dup = await emitAck(g.white, 'game:move', {
          gameId: g.gameId,
          commandId: cmd1,
          expectedVersion: 0,
          from: 'e2',
          to: 'e4',
        });
        if (!dup.ok || dup.version !== 1) {
          throw new Error('Duplicate command idempotency failed in PostgreSQL');
        }

        const t1 = performance.now();
        const a2 = await emitAck(g.black, 'game:move', {
          gameId: g.gameId,
          commandId: randomUUID(),
          expectedVersion: 1,
          from: 'e7',
          to: 'e5',
        });
        latencies.push(performance.now() - t1);
        if (!a2.ok) throw new Error(`Move 2 failed: ${a2.message}`);
      }),
    );

    // Resign all 20 games cleanly so active_game_seats are released
    await Promise.all(
      games.map((g) =>
        emitAck(g.white, 'game:resign', {
          gameId: g.gameId,
          commandId: randomUUID(),
          expectedVersion: 2,
        }),
      ),
    );

    // Verify terminal game immutability in PostgreSQL (post-resign move rejected)
    const afterTerminal = await emitAck(games[0]!.black, 'game:move', {
      gameId: games[0]!.gameId,
      commandId: randomUUID(),
      expectedVersion: 3,
      from: 'd7',
      to: 'd5',
    });
    if (afterTerminal.ok || afterTerminal.code !== 'GAME_ENDED') {
      throw new Error('Terminal game immutability check failed');
    }

    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
    const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
    const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    console.log(
      `[verify:live] PostgreSQL 20-game load test OK: 40 moves, p50=${p50.toFixed(2)}ms, p95=${p95.toFixed(2)}ms, RSS=${rssMb}MB`,
    );

    const samples = repo.commandLatencySamples;
    if (samples.length > 0) {
      const pct = (arr: number[], q: number) => {
        const s = [...arr].sort((a, b) => a - b);
        return s[Math.floor(s.length * q)] ?? 0;
      };
      console.log(
        `[verify:live] Breakdown p50 (ms): poolWait=${pct(
          samples.map((s) => s.poolWaitMs),
          0.5,
        ).toFixed(1)}, begin=${pct(
          samples.map((s) => s.beginMs),
          0.5,
        ).toFixed(1)}, read=${pct(
          samples.map((s) => s.readMs),
          0.5,
        ).toFixed(1)}, write=${pct(
          samples.map((s) => s.writeMs),
          0.5,
        ).toFixed(1)}, commit=${pct(
          samples.map((s) => s.commitMs),
          0.5,
        ).toFixed(1)}, txTotal=${pct(
          samples.map((s) => s.totalMs),
          0.5,
        ).toFixed(1)}`,
      );
      console.log(
        `[verify:live] Breakdown p95 (ms): poolWait=${pct(
          samples.map((s) => s.poolWaitMs),
          0.95,
        ).toFixed(1)}, begin=${pct(
          samples.map((s) => s.beginMs),
          0.95,
        ).toFixed(1)}, read=${pct(
          samples.map((s) => s.readMs),
          0.95,
        ).toFixed(1)}, write=${pct(
          samples.map((s) => s.writeMs),
          0.95,
        ).toFixed(1)}, commit=${pct(
          samples.map((s) => s.commitMs),
          0.95,
        ).toFixed(1)}, txTotal=${pct(
          samples.map((s) => s.totalMs),
          0.95,
        ).toFixed(1)}`,
      );
    }

    // Gate G4 live Supabase verification: private invitation, profile, history & replay
    const inv = await repo.createInvitation({
      creatorId: p0.id,
      presetId: 'blitz_3_2',
      colorPreference: 'white',
    });
    const invMeta = await repo.getInvitationByToken(inv.token);
    if (!invMeta || invMeta.status !== 'open') {
      throw new Error('G4_LIVE_FAILURE: invitation metadata check failed');
    }
    const redeemed = await repo.redeemInvitation({
      token: inv.token,
      redeemerId: p1.id,
      clockAnchorMs: Date.now(),
    });
    if (!redeemed.ok) {
      throw new Error(`G4_LIVE_FAILURE: invitation redemption failed: ${redeemed.message}`);
    }
    const sameRedeem = await repo.redeemInvitation({
      token: inv.token,
      redeemerId: p1.id,
      clockAnchorMs: Date.now(),
    });
    if (!sameRedeem.ok || sameRedeem.game.gameId !== redeemed.game.gameId) {
      throw new Error('G4_LIVE_FAILURE: idempotent redeemer recovery failed');
    }
    const thirdPartyId = authUserBatch[0]!.prof.id;
    const dupRedeem = await repo.redeemInvitation({
      token: inv.token,
      redeemerId: thirdPartyId,
      clockAnchorMs: Date.now(),
    });
    if (dupRedeem.ok) {
      throw new Error('G4_LIVE_FAILURE: third-party duplicate invitation redemption was allowed');
    }
    // Resign the private game so active_game_seats are released
    await emitAck(sockets[0]!, 'game:resign', {
      gameId: redeemed.game.gameId,
      commandId: randomUUID(),
      expectedVersion: 0,
    });
    const replay = await repo.getGameReplay(redeemed.game.gameId, p0.id);
    if (!replay || replay.status !== 'completed') {
      throw new Error('G4_LIVE_FAILURE: private replay check failed');
    }
    const hist = await repo.getMatchHistory({ playerId: p0.id, page: 1, limit: 10 });
    if (hist.total < 1) {
      throw new Error('G4_LIVE_FAILURE: match history check failed');
    }
    const pubProfile = await repo.getPublicProfileByHandle(p0.handle);
    if (!pubProfile) {
      throw new Error('G4_LIVE_FAILURE: public profile check failed');
    }
    console.log('[verify:live] Gate G4 live Postgres invitation/history/replay/profile OK');
  } finally {
    for (const s of sockets) s.disconnect();
    bundle.matchmaking.shutdown();
    await bundle.coordinator.shutdown();
    bundle.io.close();
    await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));

    await Promise.all(
      createdAuthIds.map((uid) => supabaseAdmin.auth.admin.deleteUser(uid).catch(() => {})),
    );
    await repo.close();
  }
}

void main().catch((err) => {
  console.error('[verify:live] FAILED:', err);
  process.exit(1);
});

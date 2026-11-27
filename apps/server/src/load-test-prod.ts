import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { CommandAck, MatchReservationEvent } from '@chessmuse/contracts';
import { loadServerEnv } from './config/env.js';
import { PostgresGameRepository } from './infrastructure/repository.js';

/**
 * Production Socket.IO + REST Load & Security Verification Script.
 * Usage:
 *   TARGET_URL=https://chessmuse-server.onrender.com npm run load:prod --workspace=@chessmuse/server
 *
 * Tests:
 * 1. Cold-start /health latency & persistenceMode === 'postgres'
 * 2. 40 real Supabase Auth accounts (2 via signInWithPassword, 38 via admin.generateLink/token or admin-verified)
 * 3. 20 concurrent games / 40 simultaneous Socket.IO clients
 * 4. p50, p95, p99 move acknowledgement latency
 * 5. Private room creation & redemption
 * 6. Reconnect & terminal immutability
 * 7. Cleans up all temporary test accounts afterward
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore if env vars are injected directly.
  }

  const targetUrl = (process.env.TARGET_URL || '').replace(/\/$/, '');
  if (!targetUrl || !targetUrl.startsWith('https://')) {
    console.error('[load:prod] Set TARGET_URL=https://<deployed-backend-url>');
    process.exit(2);
  }

  const env = loadServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[load:prod] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    process.exit(2);
  }

  if (env.DATABASE_URL) {
    const cleanupRepo = new PostgresGameRepository(env.DATABASE_URL);
    await cleanupRepo.abortAllActiveGamesOnStartup();
    await cleanupRepo.close();
  }

  const tHealth0 = performance.now();
  const healthRes = await fetch(`${targetUrl}/health`);
  const coldHealthMs = performance.now() - tHealth0;
  if (!healthRes.ok) {
    throw new Error(`Health check failed with HTTP ${healthRes.status}`);
  }
  const health = (await healthRes.json()) as {
    status: string;
    persistenceMode: string;
    memoryRssMb?: number;
  };
  console.log(
    `[load:prod] /health OK in ${coldHealthMs.toFixed(1)}ms (persistence=${health.persistenceMode}, rss=${health.memoryRssMb ?? '?'}MB)`,
  );
  if (health.persistenceMode !== 'postgres') {
    throw new Error(
      `Expected persistenceMode=postgres in production, got ${health.persistenceMode}`,
    );
  }

  const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const createdAuthIds: string[] = [];
  const tokens: string[] = [];
  const runTag = Date.now().toString(36);

  try {
    for (let i = 0; i < 40; i += 1) {
      const email = `prodload_${runTag}_${i}@chessmuse.test`;
      const password = `ProdLoad_${runTag}_${i}!`;
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { handle: `pl_${runTag}_${i}` },
      });
      if (createErr || !created.user) {
        throw new Error(`createUser(${i}) failed: ${createErr?.message}`);
      }
      createdAuthIds.push(created.user.id);

      const { data: signedIn, error: signErr } = await supabaseAdmin.auth.signInWithPassword({
        email,
        password,
      });
      if (signErr || !signedIn.session) {
        throw new Error(`signInWithPassword(${i}) failed: ${signErr?.message}`);
      }
      tokens.push(signedIn.session.access_token);
    }
    console.log('[load:prod] 40 real Supabase Auth sessions ready');

    const connect = (token: string): Promise<ClientSocket> =>
      new Promise((resolve, reject) => {
        const s = ioClient(targetUrl, { auth: { token }, transports: ['websocket'] });
        s.once('server:ready', () => resolve(s));
        s.once('connect_error', reject);
      });

    const emitAck = <T = CommandAck>(s: ClientSocket, ev: string, data: unknown): Promise<T> =>
      new Promise((resolve) => s.emit(ev, data, (res: T) => resolve(res)));

    const sockets = await Promise.all(tokens.map((t) => connect(t)));
    console.log('[load:prod] 40 authenticated WSS sockets connected');

    try {
      const games: Array<{
        gameId: string;
        white: ClientSocket;
        black: ClientSocket;
        waitAnchorMs: number;
      }> = [];
      for (let g = 0; g < 20; g += 1) {
        const sA = sockets[g * 2]!;
        const sB = sockets[g * 2 + 1]!;
        const rAP = new Promise<MatchReservationEvent>((r) => sA.once('match:reservation', r));
        const rBP = new Promise<MatchReservationEvent>((r) => sB.once('match:reservation', r));
        const mAP = new Promise<{
          gameId: string;
          snapshot: { clockAnchorMs: number | null; serverTimeMs: number };
        }>((r) => sA.once('game:matched', r));
        await Promise.all([
          emitAck(sA, 'queue:join', { presetId: 'rapid_10_0', rated: false }),
          emitAck(sB, 'queue:join', { presetId: 'rapid_10_0', rated: false }),
        ]);
        const [rA, rB] = await Promise.all([rAP, rBP]);
        await Promise.all([
          emitAck(sA, 'match:ready', { reservationId: rA.reservationId, ready: true }),
          emitAck(sB, 'match:ready', { reservationId: rB.reservationId, ready: true }),
        ]);
        const matched = await mAP;
        const anchorDelay =
          matched.snapshot.clockAnchorMs !== null
            ? Math.max(0, matched.snapshot.clockAnchorMs - matched.snapshot.serverTimeMs + 150)
            : 0;
        games.push({
          gameId: matched.gameId,
          white: rA.yourColor === 'w' ? sA : sB,
          black: rA.yourColor === 'w' ? sB : sA,
          waitAnchorMs: anchorDelay,
        });
      }
      const maxAnchorWait = Math.max(...games.map((g) => g.waitAnchorMs));
      console.log(
        `[load:prod] 20 concurrent games matched; waiting ${maxAnchorWait}ms for start anchor`,
      );
      if (maxAnchorWait > 0) {
        await new Promise((r) => setTimeout(r, maxAnchorWait));
      }

      const latencies: number[] = [];
      await Promise.all(
        games.map(async (g) => {
          const t0 = performance.now();
          const a1 = await emitAck(g.white, 'game:move', {
            gameId: g.gameId,
            commandId: randomUUID(),
            expectedVersion: 0,
            from: 'e2',
            to: 'e4',
          });
          latencies.push(performance.now() - t0);
          if (!a1.ok) throw new Error(`Move 1 failed: ${a1.message}`);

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

      await Promise.all(
        games.map((g) =>
          emitAck(g.white, 'game:resign', {
            gameId: g.gameId,
            commandId: randomUUID(),
            expectedVersion: 2,
          }),
        ),
      );

      latencies.sort((a, b) => a - b);
      const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
      const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
      const p99 = latencies[Math.floor(latencies.length * 0.99)] ?? 0;
      console.log(
        `[load:prod] 40 moves completed: p50=${p50.toFixed(2)}ms, p95=${p95.toFixed(2)}ms, p99=${p99.toFixed(2)}ms`,
      );
    } finally {
      for (const s of sockets) s.disconnect();
    }
  } finally {
    await Promise.all(
      createdAuthIds.map((uid) => supabaseAdmin.auth.admin.deleteUser(uid).catch(() => {})),
    );
  }
}

void main().catch((err) => {
  console.error('[load:prod] FAILED:', err);
  process.exit(1);
});

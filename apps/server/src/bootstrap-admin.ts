import { Pool } from 'pg';
import { loadServerEnv } from './config/env.js';

/**
 * CLI utility to assign the initial founder administrator role in `chess_private.staff_roles`.
 * Usage: npm run bootstrap:admin --workspace=@chessmuse/server -- <handle>
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore if env vars are provided directly.
  }
  const handle = process.argv[2]?.trim().toLowerCase();
  if (!handle || !/^[a-z0-9_]{3,24}$/.test(handle)) {
    console.error('Usage: npm run bootstrap:admin --workspace=@chessmuse/server -- <handle>');
    process.exit(2);
  }

  const env = loadServerEnv();
  if (!env.DATABASE_URL) {
    console.error('DATABASE_URL is required to bootstrap an admin.');
    process.exit(2);
  }

  const isLocal = env.DATABASE_URL.includes('localhost') || env.DATABASE_URL.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  try {
    const profRes = await pool.query<{ id: string; handle: string }>(
      `select id, handle from chess_private.profiles where handle = $1 and status = 'active'`,
      [handle],
    );
    const prof = profRes.rows[0];
    if (!prof) {
      console.error(`Active profile with handle "${handle}" not found.`);
      process.exit(1);
    }

    await pool.query(
      `insert into chess_private.staff_roles (player_id, role, granted_by)
       values ($1, 'admin', $1)
       on conflict (player_id, role) do nothing`,
      [prof.id],
    );
    await pool.query(
      `insert into chess_private.moderation_audit (actor_id, target_id, action, reason)
       values ($1, $1, 'bootstrap_admin', 'Initial founder administrator role assignment via CLI')`,
      [prof.id],
    );
    console.log(`[bootstrap:admin] Granted 'admin' role to @${prof.handle} (${prof.id})`);
  } finally {
    await pool.end();
  }
}

void main().catch((err) => {
  console.error('[bootstrap:admin] FAILED:', err);
  process.exit(1);
});

import { loadServerEnv } from './config/env.js';
import {
  InMemoryGameRepository,
  PostgresGameRepository,
  type GameRepository,
} from './infrastructure/repository.js';
import { SupabaseTokenVerifier } from './modules/auth/token-verifier.js';
import { createServerBundle } from './app.js';

async function main() {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore if .env is absent and env vars are injected directly.
  }
  const env = loadServerEnv();
  if (env.NODE_ENV === 'production') {
    if (!env.DATABASE_URL || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error(
        JSON.stringify({
          level: 'fatal',
          event: 'startup_missing_credentials',
          message:
            'Production mode requires DATABASE_URL, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY.',
        }),
      );
      process.exit(1);
    }
  }

  const repo: GameRepository = env.DATABASE_URL
    ? new PostgresGameRepository(env.DATABASE_URL)
    : new InMemoryGameRepository();

  try {
    await repo.warmUp();
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'fatal',
        event: 'database_warmup_failed',
        message: err instanceof Error ? err.message : 'Database connection failed',
      }),
    );
    process.exit(1);
  }
  const abortedOnBoot = await repo.abortAllActiveGamesOnStartup();
  if (abortedOnBoot > 0) {
    console.log(
      JSON.stringify({
        level: 'info',
        event: 'startup_aborted_games',
        count: abortedOnBoot,
      }),
    );
  }

  const verifier = new SupabaseTokenVerifier(env, repo);
  const { httpServer, coordinator, matchmaking, io } = createServerBundle({
    env,
    repo,
    verifier,
  });

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        event: 'server_listening',
        port: env.PORT,
        persistenceMode: repo.mode,
        supabaseAuth: verifier.isConfigured,
      }),
    );
  });

  const handleShutdown = async () => {
    matchmaking.shutdown();
    await coordinator.shutdown();
    io.close();
    httpServer.close();
    await repo.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void handleShutdown());
  process.on('SIGTERM', () => void handleShutdown());
}

void main();

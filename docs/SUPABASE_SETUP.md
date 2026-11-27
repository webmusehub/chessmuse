# ChessMuse — Free-Tier Supabase Setup Guide

Follow this guide to provision a **₹0 free-tier** Supabase project for authentication, PostgreSQL persistence, and Row-Level Security.

## 1. Create a Free Supabase Project

1. Sign in at [supabase.com](https://supabase.com) and create a new project on the **Free** plan (no payment method or billing upgrade required).
2. Choose the region closest to your target players (e.g., `ap-south-1` Mumbai for India).
3. Save your database password securely in a password manager (never commit it to Git).

## 2. Configure Authentication (Email/Password + Google OAuth)

1. In Supabase Dashboard → **Authentication → Providers**:
   - Ensure **Email** provider is enabled.
   - To enable **Google OAuth**, create free OAuth 2.0 Web Client credentials in Google Cloud Console with authorized redirect URI:
     `https://<your-project-ref>.supabase.co/auth/v1/callback`
   - Paste the Google Client ID and Client Secret into Supabase Google provider settings.
2. In **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000` (local dev)
   - **Redirect URLs:** Add `http://localhost:3000/auth/callback` and `http://localhost:3000/reset-password`.

## 3. Apply Database Migrations

Apply the SQL files in `supabase/migrations/` in chronological order using the Supabase SQL Editor (or `supabase db push` when linked):

1. `supabase/migrations/202611260001_core.sql`
2. `supabase/migrations/202611260002_moderation_indexes.sql`
3. `supabase/migrations/202611260003_security.sql`
4. `supabase/migrations/202611260004_invariants.sql`

> **Important:** Do NOT expose `chess_private` in Supabase Dashboard → API Settings → Exposed Schemas. All game mutations and reads go through `@chessmuse/server`.

## 4. Provision Backend Database Role

In Supabase SQL Editor, create a dedicated login role for `@chessmuse/server` (do not use `postgres` superuser in runtime):

```sql
create role chess_backend_login with login password '<STRONG_RANDOM_PASSWORD>';
grant chess_backend to chess_backend_login;
```

Use the Supabase **Session Pooler** (IPv4-compatible, e.g., `aws-0-ap-northeast-1.pooler.supabase.com:5432` with username `chess_backend_login.<project-ref>`) for `DATABASE_URL` in `apps/server/.env`, since direct `db.<ref>.supabase.co` hosts are IPv6-only on free plans.

## 5. Configure Local Environment Files

- **Web (`apps/web/.env.local`):**
  ```dotenv
  NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
  NEXT_PUBLIC_API_URL=http://localhost:3001
  NEXT_PUBLIC_SOCKET_URL=http://localhost:3001
  ```
- **Server (`apps/server/.env`):**
  ```dotenv
  NODE_ENV=development
  PORT=3001
  ALLOWED_ORIGINS=http://localhost:3000
  MAX_ACTIVE_GAMES=20
  SUPABASE_URL=https://<project-ref>.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
  DATABASE_URL=postgresql://chess_backend_login:<password>@<host>:5432/postgres
  ```

Never place `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL` in `apps/web/.env.local` or any `NEXT_PUBLIC_*` variable.

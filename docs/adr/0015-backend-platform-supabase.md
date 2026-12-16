# ADR-015 — Backend platform: Supabase

**Status:** Accepted

## Context

The domain model requires server-authoritative transactions (confirmation, points ledger, streak settlement, pairing, deletion), private couple data, EU residency, scheduled work, LLM calls, and RevenueCat webhooks. Firebase's free Spark plan cannot run Cloud Functions/server logic, and Blaze requires a credit card. The backend must be usable without a card during development.

## Decision

- **Platform** — Supabase Cloud in an EU region, free tier with no card. Supabase Auth, Postgres, Row Level Security, Edge Functions, `pg_cron`, and Realtime replace Firebase Auth/Firestore/Cloud Functions/FCM.
- **Identity** — Supabase Auth `auth.uid()` (UUID) is the RevenueCat `app_user_id`.
- **Data** — Postgres is the source of truth. Clients may read only their own/couple rows through RLS. Confirmation, points, streak settlement, pairing, leaving, deletion, and entitlement writes happen only through `SECURITY DEFINER` RPCs or Edge Functions. The service-role key never ships in the app.
- **Server logic** — Supabase Edge Functions (TypeScript/Deno) implement the RevenueCat webhook, provider-agnostic LLM adapter, hourly scheduling sweep, deletion grace/purge, and push dispatch. `pg_cron` triggers the hourly sweep.
- **Realtime** — Supabase Realtime broadcasts couple/task changes.
- **Push** — Expo Push Service with `device_tokens`; no Firebase billing account is required.
- **Secrets** — LLM, RevenueCat, and service-role secrets live in Supabase Edge Function secrets/Vault, never in the Expo bundle. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are the only public backend config.
- **Retention** — live data is purged per ADR-013; provider backups follow Supabase's retention policy for the selected plan and are documented in the privacy policy. No task text in logs.

## Consequences

- The Expo app uses `@supabase/supabase-js` and reads public config from `EXPO_PUBLIC_*` variables.
- Business rules move into Postgres functions and Edge Functions; the client stays thin.
- A Supabase project (EU region) must be created to apply migrations and deploy functions.
- LLM API usage and RevenueCat may still have their own billing; the backend itself does not require a card on the free tier.

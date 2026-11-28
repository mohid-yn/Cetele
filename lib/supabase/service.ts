import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Service-role Supabase client — BYPASSES RLS. Server-only. Two callers:
 *
 *   1. the push dispatcher (`/api/push/dispatch`), which acts for the system
 *      rather than for a signed-in user: it claims due reminders across every
 *      member and prunes dead subscriptions;
 *   2. the guest khatm start (`app/khatm/actions.ts`, D89), which makes ONE call
 *      to `create_guest_khatm_campaign`. That function is closed to anon so the
 *      server can vouch for the caller's connection, and it validates every
 *      argument itself. Nothing else in that action uses this client.
 *
 * Never import this anywhere else that a user's request can reach. Everything
 * user-facing goes through `lib/supabase/server.ts`, under RLS.
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");

  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    key,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

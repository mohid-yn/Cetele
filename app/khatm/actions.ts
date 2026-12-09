"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signOutIfStaleSession } from "@/lib/stale-session";
import { DEVICE_MAX, KHATM_CODE_RE } from "@/lib/khatm";

export type StartInput = {
  title: string;
  dedication: string;
  deadline: string;
  khatms: number;
  /** A guest's nickname. Ignored for a member, who starts as themselves. */
  name: string;
  /** The hidden spam-trap field. A person never sees it, so it stays empty. */
  website: string;
  /** Post it to this branch (D91): its admins run it, its circles see it. */
  branchId?: string;
};

export type StartResult = {
  error: string | null;
  code: string | null;
  /** A guest's owner token, returned once. Null for a member. */
  token: string | null;
};

/**
 * Start a shared khatm (D89), for a member or a guest.
 *
 * A member starts through their own session, under RLS like everything else.
 *
 * A GUEST START IS THE ONE PLACE A REQUEST USES THE SERVICE ROLE. The RPC is
 * closed to anon on purpose: it rate-limits per connection, and only this
 * server can say which connection a request came from (Vercel sets
 * `x-forwarded-for`, so a browser cannot choose it). The service role makes one
 * call, to a function that validates everything itself, and touches no table
 * directly. The address is hashed here and again in the database, and the
 * database keeps the hash for a day.
 */
export async function startKhatm(input: StartInput): Promise<StartResult> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const signedIn = Boolean(claims?.claims?.sub);
  const fields = {
    p_title: input.title,
    p_dedication: input.dedication || null,
    p_deadline: input.deadline || null,
    p_khatms: input.khatms,
  };

  if (signedIn) {
    const { data, error } = input.branchId
      ? await supabase.rpc("create_branch_khatm_campaign", {
          ...fields,
          p_branch: input.branchId,
        })
      : await supabase.rpc("create_khatm_campaign", fields);
    await signOutIfStaleSession(error);
    if (error || !data) {
      return {
        error: error?.message ?? "Couldn't start it.",
        code: null,
        token: null,
      };
    }
    return { error: null, code: data, token: null };
  }

  // A bot fills every field. Refuse with the same vague line a person would see.
  if (input.website) {
    return { error: "Couldn't start it. Try again.", code: null, token: null };
  }

  const h = await headers();
  const address =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "unknown";
  const clientKey = createHash("sha256").update(address).digest("hex");

  const { data, error } = await createServiceClient().rpc(
    "create_guest_khatm_campaign",
    { ...fields, p_name: input.name, p_client_key: clientKey },
  );
  if (error || !data) {
    return {
      error: error?.message ?? "Couldn't start it.",
      code: null,
      token: null,
    };
  }
  const res = data as { code?: string; token?: string };
  return { error: null, code: res.code ?? null, token: res.token ?? null };
}

export type KhatmSummary = {
  code: string;
  title: string;
  closed: boolean;
  khatm_count: number;
  juz_read: number;
};

/** Headline figures for the codes a guest's device remembers. */
export async function khatmSummaries(codes: string[]): Promise<KhatmSummary[]> {
  const clean = codes.filter((c) => KHATM_CODE_RE.test(c)).slice(0, DEVICE_MAX);
  if (clean.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("khatm_summaries", { p_codes: clean });
  return data ?? [];
}

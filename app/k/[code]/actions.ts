"use server";

import { createClient } from "@/lib/supabase/server";
import { signOutIfStaleSession } from "@/lib/stale-session";
import { parseSnapshot, type KhatmSnapshot } from "@/lib/khatm";

/**
 * The khatm page's writes (D89). Each one runs its RPC, then reads the page
 * again and RETURNS it, so the client replaces its state from the action's own
 * result. An in-place refetch after a Server Action is not trusted here (D45).
 */
type Result = { error: string | null; snapshot: KhatmSnapshot | null };

async function snapshotFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  code: string,
) {
  const { data } = await supabase.rpc("khatm_campaign", { p_code: code });
  return parseSnapshot(data);
}

async function run(
  code: string,
  write: (
    supabase: Awaited<ReturnType<typeof createClient>>,
  ) => PromiseLike<{ error: { message: string; code?: string } | null }>,
): Promise<Result> {
  const supabase = await createClient();
  const { error } = await write(supabase);
  await signOutIfStaleSession(error);
  const snapshot = await snapshotFor(supabase, code);
  return { error: error?.message ?? null, snapshot };
}

export async function claimJuz(
  code: string,
  khatmId: string,
  juz: number,
  guestName: string | null,
): Promise<Result & { claimId: string | null; token: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_juz", {
    p_khatm: khatmId,
    p_juz: juz,
    p_guest_name: guestName,
  });
  await signOutIfStaleSession(error);
  const snapshot = await snapshotFor(supabase, code);
  const res = (data ?? {}) as { claim_id?: string; token?: string | null };
  return {
    error: error?.message ?? null,
    snapshot,
    claimId: res.claim_id ?? null,
    token: res.token ?? null,
  };
}

/**
 * Give an open juz to someone else by name (D93). The token that comes back
 * lets this browser take it back; it never makes the juz "yours".
 */
export async function allocateJuz(
  code: string,
  khatmId: string,
  juz: number,
  name: string,
): Promise<Result & { claimId: string | null; token: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("allocate_juz", {
    p_khatm: khatmId,
    p_juz: juz,
    p_name: name,
  });
  await signOutIfStaleSession(error);
  const snapshot = await snapshotFor(supabase, code);
  const res = (data ?? {}) as { claim_id?: string; token?: string | null };
  return {
    error: error?.message ?? null,
    snapshot,
    claimId: res.claim_id ?? null,
    token: res.token ?? null,
  };
}

/** Anyone with the link may mark any juz read or unread (D93). */
export async function setJuzRead(
  code: string,
  claimId: string,
  read: boolean,
  token: string | null,
): Promise<Result> {
  return run(code, (s) =>
    s.rpc("set_juz_read", { p_claim: claimId, p_read: read, p_token: token }),
  );
}

export async function releaseJuz(
  code: string,
  claimId: string,
  token: string | null,
  ownerToken: string | null,
): Promise<Result> {
  return run(code, (s) =>
    s.rpc("release_juz", {
      p_claim: claimId,
      p_token: token,
      p_owner_token: ownerToken,
    }),
  );
}

// `ownerToken` is a guest creator's proof. A member runs their khatm by account
// and passes null.

export async function addKhatm(
  code: string,
  campaignId: string,
  ownerToken: string | null,
): Promise<Result> {
  return run(code, (s) =>
    s.rpc("add_khatm", { p_campaign: campaignId, p_token: ownerToken }),
  );
}

export async function removeKhatm(
  code: string,
  khatmId: string,
  ownerToken: string | null,
): Promise<Result> {
  return run(code, (s) =>
    s.rpc("remove_khatm", { p_khatm: khatmId, p_token: ownerToken }),
  );
}

export async function setCampaignClosed(
  code: string,
  campaignId: string,
  closed: boolean,
  ownerToken: string | null,
): Promise<Result> {
  return run(code, (s) =>
    s.rpc("set_khatm_campaign_closed", {
      p_campaign: campaignId,
      p_closed: closed,
      p_token: ownerToken,
    }),
  );
}

/** Returns rather than redirects, so the client can forget the code first. */
export async function deleteCampaign(
  campaignId: string,
  ownerToken: string | null,
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_khatm_campaign", {
    p_campaign: campaignId,
    p_token: ownerToken,
  });
  await signOutIfStaleSession(error);
  return { error: error?.message ?? null };
}

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { q } from "@/lib/db-log";
import { signOutIfStaleSession } from "@/lib/stale-session";
import { GOAL_BATCH_MAX } from "@/lib/branch-goal";

/**
 * Group dhikr goals on a branch (D91). Every check (who may post, who may
 * run it, batch size, closing at the target) is in the database (0049); these
 * only relay and refresh the screens that show a goal.
 */

export type NewGoal = {
  title: string;
  details: string;
  target: number;
  deadline: string;
};

export async function createGoal(
  branchId: string,
  input: NewGoal,
): Promise<{ error: string | null; code: string | null }> {
  const supabase = await createClient();
  const { data, error } = await q(
    "rpc.create_branch_goal",
    supabase.rpc("create_branch_goal", {
      p_branch: branchId,
      p_title: input.title,
      p_details: input.details || null,
      p_target: input.target,
      p_deadline: input.deadline || null,
    }),
  );
  await signOutIfStaleSession(error);
  if (error || !data)
    return { error: error?.message ?? "Couldn't post it.", code: null };
  revalidatePath(`/admin/branches/${branchId}`);
  return { error: null, code: data };
}

export type AddResult = {
  error: string | null;
  total: number | null;
  mine: number | null;
  closed: boolean;
};

export async function addToGoal(
  goalId: string,
  count: number,
): Promise<AddResult> {
  const n = Math.min(GOAL_BATCH_MAX, Math.max(1, Math.floor(count)));
  const supabase = await createClient();
  const { data, error } = await q(
    "rpc.add_to_branch_goal",
    supabase.rpc("add_to_branch_goal", { p_goal: goalId, p_count: n }),
  );
  await signOutIfStaleSession(error);
  if (error || !data || typeof data !== "object")
    return {
      error: error?.message ?? "Couldn't save that.",
      total: null,
      mine: null,
      closed: false,
    };
  const r = data as { total?: number; mine?: number; closed?: boolean };
  return {
    error: null,
    total: Number(r.total ?? 0),
    mine: Number(r.mine ?? 0),
    closed: r.closed === true,
  };
}

export async function setGoalClosed(
  goalId: string,
  code: string,
  closed: boolean,
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await q(
    "rpc.set_branch_goal_closed",
    supabase.rpc("set_branch_goal_closed", {
      p_goal: goalId,
      p_closed: closed,
    }),
  );
  await signOutIfStaleSession(error);
  if (error) return { error: error.message };
  revalidatePath(`/goal/${code}`);
  return { error: null };
}

export async function deleteGoal(
  goalId: string,
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await q(
    "rpc.delete_branch_goal",
    supabase.rpc("delete_branch_goal", { p_goal: goalId }),
  );
  await signOutIfStaleSession(error);
  if (error) return { error: error.message };
  revalidatePath("/admin/branches", "layout");
  return { error: null };
}

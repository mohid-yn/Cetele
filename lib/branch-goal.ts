/**
 * Group dhikr goals on a branch (D91): "a million salawat", counted by everyone
 * in the branch's circles and by anyone with the link who has an account.
 * Pure helpers only, so `pnpm test:unit` can pin them with no database.
 */

export const GOAL_CODE_RE = /^[a-z0-9]{8}$/;

/** The server takes at most this many taps in one call (0049). */
export const GOAL_BATCH_MAX = 1000;

/** Targets offered as one tap on the form; any number can be typed. */
export const GOAL_PRESETS = [1_000, 10_000, 100_000, 1_000_000] as const;

export type GoalSnapshot = {
  id: string;
  code: string;
  title: string;
  details: string | null;
  target: number;
  deadline: string | null;
  closed: boolean;
  total: number;
  people: number;
  mine: number;
  branchName: string;
  signedIn: boolean;
  canManage: boolean;
};

/** `branch_goal(code)`'s JSON, checked. Null for an unknown code. */
export function parseGoal(raw: unknown): GoalSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.code !== "string") return null;
  const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
  return {
    id: r.id,
    code: r.code,
    title: String(r.title ?? ""),
    details: typeof r.details === "string" ? r.details : null,
    target: num(r.target),
    deadline: typeof r.deadline === "string" ? r.deadline : null,
    closed: r.closed === true,
    total: num(r.total),
    people: num(r.people),
    mine: num(r.mine),
    branchName: String(r.branch_name ?? ""),
    signedIn: r.signed_in === true,
    canManage: r.can_manage === true,
  };
}

/** Whole percent reached, 0–100. Never rounds UP to 100 before it is reached. */
export function goalPercent(total: number, target: number): number {
  if (target <= 0) return 0;
  if (total >= target) return 100;
  return Math.min(99, Math.floor((total / target) * 100));
}

/** 1,000,000 → "1,000,000"; the full figure, which is the point of the goal. */
export function formatCount(n: number): string {
  return new Intl.NumberFormat("en").format(n);
}

/** 1,000,000 → "1M", 12,500 → "12.5K": for tight spaces like a Today card. */
export function formatCompact(n: number): string {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

/** Taps waiting to be sent, split into batches the server accepts. */
export function batches(pending: number): number[] {
  const out: number[] = [];
  let left = Math.max(0, Math.floor(pending));
  while (left > 0) {
    const n = Math.min(GOAL_BATCH_MAX, left);
    out.push(n);
    left -= n;
  }
  return out;
}

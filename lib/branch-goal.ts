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

/** One-tap amounts under the goal's counter: a tasbih round, a hundred, a thousand. */
export const GOAL_ADD_PRESETS = [33, 100, 1_000] as const;

/**
 * The most one typed amount may add. Not a server rule (that is 1000 a call,
 * and `batches` splits past it): a guard against a slipped extra zero landing
 * in a shared total that nobody can take back out.
 */
export const GOAL_ADD_MAX = 10_000;

/**
 * A typed amount, read the way a person writes it ("1,000", " 250 "). Null for
 * anything that is not a whole number from 1 to `GOAL_ADD_MAX`.
 */
export function parseAddAmount(text: string): number | null {
  const t = text.trim().replace(/[,\s_]/g, "");
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= GOAL_ADD_MAX ? n : null;
}

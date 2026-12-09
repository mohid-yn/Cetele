import { cn } from "@/lib/utils";

export type TileTone = "accent" | "primary" | "quiet";

/**
 * The branch page's action tiles (D85): New camp, Weekly halaqah and, for
 * organisers, Add roadmap. One look so the three read as one row of verbs.
 * `quiet` is for the roadmap tile: it applies something that already exists
 * rather than creating, and orange stays the one primary action (camp).
 */
export function tileClass(tone: TileTone, className?: string) {
  return cn(
    "flex min-h-16 flex-col justify-center gap-0.5 rounded-2xl px-4 py-3 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    tone === "accent" &&
      "bg-accent text-accent-foreground hover:bg-accent-hover",
    tone === "primary" &&
      "bg-primary-100 text-primary-800 hover:bg-primary-200",
    tone === "quiet" &&
      "border border-border bg-card text-foreground hover:bg-surface-hover",
    className,
  );
}

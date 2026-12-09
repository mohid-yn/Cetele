import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { buttonVariants, cardVariants } from "@/components/ui";
import { WebAppLogo } from "@/components/ui/logo";
import { ArrowLeftIcon, BeadsIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/server";
import {
  GOAL_CODE_RE,
  formatCount,
  goalPercent,
  parseGoal,
} from "@/lib/branch-goal";
import { cn } from "@/lib/utils";
import { GoalClient } from "./goal-client";

/**
 * /goal/[code] — a branch's group dhikr goal (D91).
 *
 * Outside the (app) layout, like a khatm link (/k): it goes round WhatsApp, so
 * it opens on the goal and nothing else. Anyone with the link sees progress;
 * adding needs an account (0049), so a signed-out visitor is offered sign-in.
 */
const load = cache(async (code: string) => {
  if (!GOAL_CODE_RE.test(code.toLowerCase())) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("branch_goal", { p_code: code });
  return parseGoal(data);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const goal = await load(code);
  if (!goal) return { title: "Goal not found · Cetele" };
  const description = `${formatCount(goal.total)} of ${formatCount(goal.target)} · ${goalPercent(goal.total, goal.target)}%. Add yours.`;
  return {
    title: `${goal.title} · Cetele`,
    description,
    openGraph: { title: `${goal.branchName}: ${goal.title}`, description },
    robots: { index: false, follow: false },
  };
}

export default async function GoalPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const goal = await load(code);

  if (!goal) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[28rem] flex-col justify-center gap-6 px-4 py-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
            <BeadsIcon className="size-7" />
          </div>
        </div>
        <div
          className={cn(
            cardVariants({ padding: "md" }),
            "flex flex-col gap-3 text-center",
          )}
        >
          <p className="text-sm font-medium text-foreground">
            This goal link isn&rsquo;t valid
          </p>
          <p className="text-xs text-muted-foreground">
            It may have been deleted or mistyped. Ask whoever shared it for the
            link again.
          </p>
          <Link href="/" className={buttonVariants({ variant: "tonal" })}>
            Open Cetele
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[36rem] flex-col gap-6 px-4 pt-6 pb-16 lg:max-w-[var(--container-page)] lg:px-10 lg:pt-8 lg:pb-12">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> Cetele
        </Link>
        <Link
          href="/"
          aria-label="Cetele home"
          className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WebAppLogo className="h-6 w-auto" />
        </Link>
      </div>
      <GoalClient initial={goal} />
    </main>
  );
}

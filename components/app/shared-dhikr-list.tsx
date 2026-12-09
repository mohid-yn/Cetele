import Link from "next/link";
import { Card, ProgressBar } from "@/components/ui";
import { BeadsIcon, BookIcon, ChevronRightIcon } from "@/components/app/icons";
import { formatCompact, goalPercent } from "@/lib/branch-goal";
import { formatDeadline } from "@/lib/khatm";

export type SharedDhikrItem = {
  kind: "goal" | "khatm";
  code: string;
  title: string;
  branchName: string;
  done: number;
  total: number;
  mine: number;
  deadline: string | null;
};

/** Map a `branch_items_for_me` row (0049). */
export function toSharedDhikr(r: {
  kind: string;
  code: string;
  title: string;
  branch_name: string;
  done: number;
  total: number;
  mine: number;
  deadline: string | null;
}): SharedDhikrItem {
  return {
    kind: r.kind === "goal" ? "goal" : "khatm",
    code: r.code,
    title: r.title,
    branchName: r.branch_name,
    done: Number(r.done),
    total: Number(r.total),
    mine: Number(r.mine),
    deadline: r.deadline,
  };
}

/**
 * The open group khatms and dhikr goals a member's branches have posted
 * (D91), as rows on Events. Each says how far everyone has got and what the
 * member has put in, and opens the khatm or goal page.
 */
export function SharedDhikrList({ items }: { items: SharedDhikrItem[] }) {
  return (
    <Card className="overflow-hidden">
      <ul className="flex flex-col divide-y divide-border">
        {items.map((i) => {
          const goal = i.kind === "goal";
          const pct = goal
            ? goalPercent(i.done, i.total)
            : i.total > 0
              ? Math.floor((i.done / i.total) * 100)
              : 0;
          const yours = goal
            ? i.mine > 0
              ? `you ${formatCompact(i.mine)}`
              : "not joined yet"
            : i.mine > 0
              ? `you hold ${i.mine} juz`
              : "not joined yet";
          return (
            <li key={`${i.kind}-${i.code}`}>
              <Link
                href={goal ? `/goal/${i.code}` : `/k/${i.code}`}
                className="flex min-h-20 items-center gap-3 px-4 py-3 hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-800">
                  {goal ? (
                    <BeadsIcon aria-hidden className="size-5" />
                  ) : (
                    <BookIcon aria-hidden className="size-5" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-muted-foreground">
                      {goal ? "Dhikr goal" : "Group khatm"} · {i.branchName}
                      {i.deadline && ` · aim ${formatDeadline(i.deadline)}`}
                    </span>
                    <span className="block truncate font-medium text-foreground">
                      {i.title}
                    </span>
                  </span>
                  <ProgressBar
                    value={i.done}
                    max={Math.max(1, i.total)}
                    aria-label={`${pct}% done`}
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {goal
                      ? `${formatCompact(i.done)} of ${formatCompact(i.total)}`
                      : `${i.done} of ${i.total} juz read`}{" "}
                    · {pct}% · {yours}
                  </span>
                </span>
                <ChevronRightIcon
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

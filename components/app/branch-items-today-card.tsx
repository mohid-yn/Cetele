"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Card } from "@/components/ui";
import { BeadsIcon, BookIcon, ChevronRightIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/client";
import { q } from "@/lib/db-log";
import { easeBrand, DURATION } from "@/lib/motion";
import { formatCompact, goalPercent } from "@/lib/branch-goal";

type Item = {
  kind: "goal" | "khatm";
  code: string;
  title: string;
  branchName: string;
  done: number;
  total: number;
};

/** At most this many rows: Today is for today's dhikr first. */
const MAX_ROWS = 2;

/**
 * What a member's branches have posted for everyone to join (D91): a dhikr
 * goal or a group khatm. Same rules as the events and khatm cards: fetched
 * after paint, below the rings, absent when there is nothing.
 *
 * A branch khatm the member already holds a juz in is left to the khatm card,
 * which says what they owe; this one is the invitation to join.
 */
export function BranchItemsTodayCard() {
  const [items, setItems] = React.useState<Item[]>([]);

  React.useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await q(
        "today.branch_items_for_me (0049)",
        createClient().rpc("branch_items_for_me"),
      );
      if (!live) return;
      setItems(
        (data ?? [])
          .filter((r) => !(r.kind === "khatm" && Number(r.mine) > 0))
          .slice(0, MAX_ROWS)
          .map((r) => ({
            kind: r.kind === "goal" ? "goal" : "khatm",
            code: r.code,
            title: r.title,
            branchName: r.branch_name,
            done: Number(r.done),
            total: Number(r.total),
          })),
      );
    })().catch(() => {
      // A failure here must never surface on Today; the card just stays away.
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <AnimatePresence initial={false}>
      {items.length > 0 && (
        <motion.section
          key="branch-items"
          aria-label="From your branch"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={easeBrand(DURATION.base)}
        >
          <Card className="overflow-hidden">
            <ul className="flex flex-col divide-y divide-border">
              {items.map((i) => (
                <li key={`${i.kind}-${i.code}`}>
                  <Link
                    href={
                      i.kind === "goal" ? `/goal/${i.code}` : `/k/${i.code}`
                    }
                    className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-800">
                      {i.kind === "goal" ? (
                        <BeadsIcon aria-hidden className="size-5" />
                      ) : (
                        <BookIcon aria-hidden className="size-5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-muted-foreground tabular-nums">
                        {i.branchName} ·{" "}
                        {i.kind === "goal"
                          ? `${formatCompact(i.done)} of ${formatCompact(i.total)} · ${goalPercent(i.done, i.total)}%`
                          : `${i.done} of ${i.total} juz read`}
                      </span>
                      <span className="block truncate font-medium text-foreground">
                        {i.title}
                      </span>
                    </span>
                    <ChevronRightIcon
                      aria-hidden
                      className="size-5 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

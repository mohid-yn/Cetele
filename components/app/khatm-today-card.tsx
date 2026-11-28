"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { buttonVariants, Card } from "@/components/ui";
import { BookIcon, ChevronRightIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/client";
import { q } from "@/lib/db-log";
import { easeBrand, DURATION } from "@/lib/motion";
import { khatmNudge, type KhatmNudge } from "@/lib/khatm";

/**
 * Today's one line about shared khatms (D89), or nothing.
 *
 * Shared khatms are not a tab: they come in bursts (a death, Ramadan), so a tab
 * would sit empty most weeks. They surface here instead, under the same rules
 * as the events card:
 *   * fetched in the browser AFTER the screen has painted, so the rings are
 *     tappable first;
 *   * below the rings, so arriving late moves nothing under the thumb;
 *   * shown only when there is something to do (`khatmNudge`), absent otherwise.
 *
 * Asked fresh each time Today mounts: it is one small RPC, and a juz marked
 * read on the khatm page must not still be nagged about on the way back.
 */
export function KhatmTodayCard() {
  const [nudge, setNudge] = React.useState<KhatmNudge | null>(null);

  React.useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await q(
        "today.my_khatm_campaigns",
        createClient().rpc("my_khatm_campaigns"),
      );
      if (live) setNudge(khatmNudge(data ?? []));
    })().catch(() => {
      // A failure here must never surface on Today; the card just stays away.
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <AnimatePresence initial={false}>
      {nudge && (
        <motion.section
          key={nudge.code}
          aria-label="Shared khatm"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={easeBrand(DURATION.base)}
        >
          <Card className="p-4">
            <Link
              href={`/k/${nudge.code}`}
              className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-800">
                <BookIcon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-muted-foreground tabular-nums">
                  {nudge.kind === "read"
                    ? nudge.unread === 1
                      ? "1 juz for you to read"
                      : `${nudge.unread} juz for you to read`
                    : `Your khatm · ${nudge.read} of ${nudge.total} read`}
                </span>
                <span className="block truncate font-medium text-foreground">
                  {nudge.title}
                </span>
              </span>
              {nudge.kind === "read" ? (
                // A label styled as the button, not a <button>: the whole row is
                // already the link, and a button inside a link is invalid.
                <span
                  className={buttonVariants({ size: "sm", variant: "tonal" })}
                >
                  Open
                </span>
              ) : (
                <ChevronRightIcon
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground"
                />
              )}
            </Link>
          </Card>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

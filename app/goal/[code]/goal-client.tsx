"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ProgressBar,
} from "@/components/ui";
import { CheckIcon, LinkIcon } from "@/components/app/icons";
import { InlineAlert } from "@/components/app/inline-alert";
import { hapticCelebrate, hapticTick } from "@/lib/haptics";
import {
  batches,
  formatCount,
  goalPercent,
  type GoalSnapshot,
} from "@/lib/branch-goal";
import { formatDeadline } from "@/lib/khatm";
import { addToGoal, deleteGoal, setGoalClosed } from "../actions";

/** Taps wait this long after the last one before they are sent together. */
const FLUSH_MS = 600;

/**
 * The goal's counter (D91). Taps are counted on the screen at once and sent in
 * batches (at most 1000 a call, 0049), the way the count screen batches dhikr.
 * Leaving the page sends whatever is waiting.
 */
export function GoalClient({ initial }: { initial: GoalSnapshot }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [goal, setGoal] = React.useState(initial);
  const [pending, setPending] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const pendingRef = React.useRef(0);
  const timer = React.useRef<number | null>(null);
  const sending = React.useRef(false);
  // The flush re-arms itself for taps that land mid-send, through this ref.
  const flushRef = React.useRef<() => void>(() => {});

  const flush = React.useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (sending.current || pendingRef.current === 0) return;
    sending.current = true;
    const parts = batches(pendingRef.current);
    for (const n of parts) {
      const res = await addToGoal(goal.id, n);
      if (res.error) {
        setError(res.error);
        // A closed goal takes no more: drop what is waiting rather than
        // retrying it forever.
        pendingRef.current = 0;
        setPending(0);
        break;
      }
      pendingRef.current -= n;
      setPending(pendingRef.current);
      setGoal((g) => {
        const reached = !g.closed && res.closed;
        if (reached) hapticCelebrate();
        return {
          ...g,
          total: res.total ?? g.total,
          mine: res.mine ?? g.mine,
          closed: res.closed || g.closed,
          people: g.mine === 0 && (res.mine ?? 0) > 0 ? g.people + 1 : g.people,
        };
      });
    }
    sending.current = false;
    // Taps that arrived while sending go in the next round.
    if (pendingRef.current > 0)
      timer.current = window.setTimeout(() => flushRef.current(), FLUSH_MS);
  }, [goal.id]);

  React.useEffect(() => {
    flushRef.current = () => void flush();
  }, [flush]);

  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  const tap = () => {
    if (goal.closed || !goal.signedIn) return;
    hapticTick();
    setError(null);
    pendingRef.current += 1;
    setPending(pendingRef.current);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), FLUSH_MS);
  };

  const total = goal.total + pending;
  const mine = goal.mine + pending;
  const pct = goalPercent(total, goal.target);
  const left = Math.max(0, goal.target - total);
  const reached = total >= goal.target;

  const toggleClosed = async () => {
    setBusy(true);
    const res = await setGoalClosed(goal.id, goal.code, !goal.closed);
    setBusy(false);
    if (res.error) return setError(res.error);
    setGoal((g) => ({ ...g, closed: !g.closed }));
    router.refresh();
  };

  return (
    // Phone: one column, counter under the total. Desktop: the goal on the
    // left, the counter in its own column on the right, held in view while
    // the left scrolls. The wrappers are `contents` below lg so `order` can
    // interleave their children into the phone's single column.
    <div className="flex flex-col gap-6 lg:grid lg:flex-1 lg:grid-cols-2 lg:content-center lg:items-center lg:gap-x-12 xl:gap-x-20">
      <div className="contents lg:flex lg:flex-col lg:gap-8">
        <header className="order-1 flex flex-col gap-2 lg:order-none">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="primary" size="sm">
              Dhikr goal
            </Badge>
            <span className="text-sm text-muted-foreground">
              {goal.branchName}
            </span>
            {goal.closed && (
              <Badge variant={reached ? "success" : "neutral"} size="sm">
                {reached ? "Reached" : "Closed"}
              </Badge>
            )}
          </div>
          <h1 className="font-display text-3xl font-bold text-balance wrap-anywhere text-foreground lg:text-5xl xl:text-6xl">
            {goal.title}
          </h1>
          {goal.details && (
            <p className="max-w-prose text-sm whitespace-pre-line text-muted-foreground lg:text-base">
              {goal.details}
            </p>
          )}
        </header>

        <Card className="order-2 flex flex-col gap-3 p-5 lg:order-none lg:gap-4 lg:p-8">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-4xl font-bold text-foreground tabular-nums lg:text-6xl">
              {formatCount(total)}
            </span>
            <span className="text-sm text-muted-foreground tabular-nums lg:text-lg">
              of {formatCount(goal.target)}
            </span>
          </p>
          <ProgressBar
            value={total}
            max={goal.target}
            tone={reached ? "success" : undefined}
            aria-label={`${pct}% of the goal`}
          />
          <p className="text-xs text-muted-foreground tabular-nums lg:text-sm">
            {pct}% · {goal.people} {goal.people === 1 ? "person" : "people"}
            {!reached && ` · ${formatCount(left)} to go`}
            {goal.deadline && ` · aim ${formatDeadline(goal.deadline)}`}
          </p>
        </Card>

        <div className="order-5 flex justify-center lg:order-none lg:justify-start">
          <ShareButton title={goal.title} />
        </div>

        {goal.canManage && (
          <Card className="order-6 flex flex-col gap-3 border-dashed p-4 lg:order-none">
            <p className="text-sm font-semibold text-foreground">
              For admins of {goal.branchName}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void toggleClosed()}
              >
                {goal.closed ? "Reopen" : "Close it"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-danger"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Button>
            </div>
          </Card>
        )}
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <div className="order-3 lg:order-none">
          {goal.closed ? (
            <p className="rounded-2xl bg-success-100 px-4 py-3 text-center text-sm font-medium text-success-800">
              {reached
                ? "Goal reached. May it be accepted from everyone who took part."
                : "This goal is closed."}
            </p>
          ) : goal.signedIn ? (
            <section
              aria-label="Add to the goal"
              className="flex flex-col items-center gap-3 lg:min-h-[min(72dvh,46rem)] lg:justify-center lg:gap-5 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-10"
            >
              <motion.button
                type="button"
                onClick={tap}
                whileTap={reduce ? undefined : { scale: 0.96 }}
                className="grid size-48 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-ring lg:size-[clamp(15rem,42dvh,26rem)]"
                aria-label={`Add one. You have added ${formatCount(mine)}.`}
              >
                <span className="flex flex-col items-center">
                  <span className="font-display text-5xl font-bold tabular-nums lg:text-7xl">
                    {formatCount(mine)}
                  </span>
                  <span className="text-sm font-medium opacity-90 lg:text-base">
                    your part · tap
                  </span>
                </span>
              </motion.button>
              <p
                className="text-xs text-muted-foreground lg:text-sm"
                aria-live="polite"
              >
                {pending > 0 ? "Saving…" : "Saved"}
              </p>
            </section>
          ) : (
            <Card className="flex flex-col items-center gap-3 p-5 text-center">
              <p className="text-sm text-foreground">
                Sign in to add yours. Every tap counts towards the total.
              </p>
              <Link
                href={`/?next=${encodeURIComponent(`/goal/${goal.code}`)}`}
                className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover"
              >
                Sign in
              </Link>
            </Card>
          )}
        </div>
        <div className="order-4 lg:order-none">
          <InlineAlert>{error}</InlineAlert>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const res = await deleteGoal(goal.id);
          if (res.error) {
            setError(res.error);
            return;
          }
          router.push("/groups");
        }}
        title="Delete this goal?"
        description="The link stops working and everyone's count is lost. This can't be undone."
        confirmLabel="Delete"
      />
    </div>
  );
}

/** Native share sheet where there is one (phones), otherwise copy the link. */
function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = React.useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard refused: the address bar still has the link.
    }
  };
  return (
    <Button
      variant="tonal"
      size="sm"
      onClick={share}
      leadingIcon={
        copied ? (
          <CheckIcon aria-hidden className="size-4" />
        ) : (
          <LinkIcon aria-hidden className="size-4" />
        )
      }
    >
      {copied ? "Link copied" : "Share the link"}
    </Button>
  );
}

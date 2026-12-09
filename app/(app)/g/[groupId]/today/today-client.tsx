"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { DURATION, easeBrand } from "@/lib/motion";
import {
  Avatar,
  Button,
  Eyebrow,
  Grid,
  ProgressBar,
  ProgressRing,
  Screen,
  buttonVariants,
  cardVariants,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { GroupSwitcher } from "@/components/app/group-switcher";
import { SectionHeading } from "@/components/app/section-heading";
import { StreakChip } from "@/components/app/streak-chip";
import { useCelebration } from "@/components/app/celebration";
import {
  DayStrip,
  fmtLongDate,
  fmtShortDate,
} from "@/components/app/day-strip";
import {
  BookIcon,
  CheckIcon,
  PlusIcon,
  ChevronRightIcon,
  HandsIcon,
  TargetIcon,
} from "@/components/app/icons";
import { groupHref } from "@/lib/group-href";
import { useLocalToday } from "@/lib/use-local-today";
import { usePropState } from "@/lib/use-prop-state";
import { hapticCelebrate, hapticTick } from "@/lib/haptics";
import { milestoneCrossed } from "@/lib/quick-count";
import { playComplete } from "@/lib/sound";
import { useQuickCount } from "./use-quick-count";
import { GoalsDialog } from "./goals-dialog";
import type { LinkableTask, LinkedSibling } from "@/lib/task-links";
import { isDueOn, daysUntilDue, dueLabel, frequencyLabel } from "@/lib/goals";
import { visibleOn, assignedOn, type Assignment } from "@/lib/assignments";
import { targetOn, frequencyOn, type ConfigVersion } from "@/lib/task-config";
import { shareOn, effectiveTarget, type Share } from "@/lib/shares";
import type { Landmark } from "@/lib/retention";
import { langOf } from "@/lib/text-direction";
import {
  PeerReactions,
  type ReactionTally,
} from "@/components/app/peer-reactions";
import { FreshStartBanner } from "@/components/app/fresh-start";
import { UpNextCard } from "@/components/app/up-next-card";
import { KhatmTodayCard } from "@/components/app/khatm-today-card";
import { BranchItemsTodayCard } from "@/components/app/branch-items-today-card";
import { WelcomeCard } from "@/components/app/welcome-card";

/**
 * Client leaf for the server-first Today (M3 + the v2 retention layer). Layout
 * and copy mirror the mock screen; data arrives as props. Today now carries
 * three of the six v2 surfaces: the fresh-start banner (CET-19), the endowed-
 * progress welcome (CET-21), and one-tap peer reactions on a finished peer
 * (CET-18).
 */

export type TodayTask = {
  id: string;
  label: string;
  subtitle: string | null;
  /** MY share — what "done" means for the day, the streak and every rollup.
   *  The circle's default unless an admin raised me (D61). Never replaced by
   *  the personal goal. */
  target: number;
  /** What I am aiming at (D51). Equal to `target` unless I raised it. */
  goal: number;
  /** The circle's cycle in days (0021). 1 = daily. */
  frequencyDays: number;
  /** My own denser cycle, if I set one. */
  myFrequencyDays: number | null;
  /** The day the cycle counts from (`tasks.created_at`). */
  createdOn: string;
  /** Tasks in OTHER circles I have called the same act (D64). Dormant entries
   *  (a circle I have left) are included — they are the only place the member
   *  can still clear them. */
  links: LinkedSibling[];
  /** The one cross-circle task worth offering to link this to, or null. */
  linkSuggestion: LinkableTask | null;
  /** I added this one for myself (0036, D70) — so I may remove it, and the
   *  circle's collective bar does not count it. False for everything the
   *  circle asks of me, which is the ordinary case. */
  personal: boolean;
};

export type CircleMember = {
  userId: string;
  name: string;
  closed: number;
  total: number;
  isMe: boolean;
  /** Every ring closed — the trigger for a reaction row. */
  done: boolean;
  tally: ReactionTally;
};

export function TodayClient({
  groupId,
  groupName,
  firstName,
  timeZone,
  todayISO: serverTodayISO,
  streak,
  counts,
  circle,
  collectivePct,
  cheersForMe,
  landmark,
  welcome,
  me,
  shares,
  assignments,
  versions,
  linkCandidates,
  tasks: allTasks,
}: {
  groupId: string;
  groupName: string;
  /**
   * Every task I carry in my OTHER circles (D64) — the menu the link pane in
   * "My goals" offers. Empty for a member in one circle, which is most of them.
   */
  linkCandidates: LinkableTask[];
  firstName: string;
  /** The member's day boundary (profiles.timezone, D34). */
  timeZone: string;
  todayISO: string;
  streak: number;
  tasks: TodayTask[];
  /** My own user id — the subject of every assignment question below. */
  me: string;
  /**
   * Assignment intervals touching me, for this circle's tasks (0023). Passed
   * as intervals rather than a pre-filtered list because the day-strip renders
   * a fortnight: which tasks were mine depends on WHICH DAY is selected.
   */
  assignments: Assignment[];
  /**
   * Every target/cycle this circle's tasks have run under (0024). Intervals for
   * the same reason as the assignments above: what a day asked for depends on
   * WHICH DAY, and the strip renders a fortnight of them.
   */
  versions: ConfigVersion[];
  /**
   * Every share this circle has asked of its members (0032). Intervals for the
   * same reason again: what I owed on a day depends on the share in force THAT
   * day, so an admin raising me this morning must not re-mark my fortnight.
   */
  shares: Share[];
  /** date → taskId → my count (last 14 days) */
  counts: Record<string, Record<string, number>>;
  circle: CircleMember[];
  collectivePct: number;
  /** Encouragements I've received today (CET-18). */
  cheersForMe: number;
  /** A fresh-start landmark to surface, if any (CET-19). */
  landmark: Landmark | null;
  /** Day-one endowed-progress welcome (CET-21). */
  welcome: boolean;
}) {
  const router = useRouter();
  const [date, setDate] = React.useState(serverTodayISO);
  // Track the member's REAL local today across their midnight (a PWA is exactly
  // the app left open overnight): when the day flips, follow it if they were on
  // "today" and refresh so rings/circle re-read the new day's server data.
  const todayISO = useLocalToday(timeZone, serverTodayISO, (next, prev) => {
    setDate((d) => (d === prev ? next : d));
    router.refresh();
  });
  const isToday = date === todayISO;

  // Only the tasks that are MINE (0023). Everything below — the rings, the
  // day-strip's done-marks, the glance, the goals dialog — reads `tasks`, so
  // scoping once here keeps them all in step.
  //
  // `visibleOn`, not `assignedOn`: a task assigned to me this morning must still
  // be offered on yesterday, or the day-strip could never repair a day (D48) and
  // would just refuse with nothing on screen saying why. The engine still judges
  // strictly — `private.obligations` credits a past day only if the task was
  // actually mine then, or I completed it.
  const tasks = React.useMemo(
    () =>
      allTasks.filter((t) =>
        visibleOn(assignments, t.id, me, date, todayISO, timeZone),
      ),
    [allTasks, assignments, me, date, todayISO, timeZone],
  );

  // My own bar per task (D51), held locally so a save from the goals dialog
  // re-renders the rings from the WRITE's own return rather than a refetch
  // (D45). Re-seeds whenever the server sends new tasks — usePropState compares
  // identity, and the memo gives a fresh object exactly when `tasks` changes.
  const [goalsOpen, setGoalsOpen] = React.useState(false);
  const goalSeed = React.useMemo(
    () => Object.fromEntries(tasks.map((t) => [t.id, t.goal])),
    [tasks],
  );
  const [goalById, setGoalById] =
    usePropState<Record<string, number>>(goalSeed);
  const goalOf = (t: TodayTask) => goalById[t.id] ?? t.goal;
  // Same shape for the member's own cycle (0021): reconciled from the write,
  // so a saved frequency re-renders the rings without a refetch (D45). The
  // server's effective value comes back, so a CLEAR returns the circle's own.
  const freqSeed = React.useMemo(
    () =>
      Object.fromEntries(
        tasks.map((t) => [t.id, t.myFrequencyDays ?? t.frequencyDays]),
      ),
    [tasks],
  );
  const [freqById, setFreqById] =
    usePropState<Record<string, number>>(freqSeed);

  // Taps on a ring are folded in here, so the headline, the circle figure and the
  // day strip all move with the ring rather than waiting for a refresh.
  const quick = useQuickCount(groupId);
  const { celebrate } = useCelebration();
  const countOn = (taskId: string, d: string) => {
    const server = counts[d]?.[taskId] ?? 0;
    return quick.countFor(taskId, d, server);
  };
  // What the circle asked of ME for this task on this day (0024 + 0032) — my
  // share folded over the circle's as-of target. An admin may have moved either
  // since; a past day is judged by what IT asked for, as `obligations` does.
  const targetOnDay = (t: TodayTask, d: string) =>
    effectiveTarget(
      shareOn(shares, t.id, me, d, timeZone),
      targetOn(versions, t.id, d, timeZone, t.target),
    );
  // The schedule this task ran under on that day. `mine` decides whether the
  // member's own denser cycle is folded in: it is an AIM, so it belongs to what
  // the screen offers and never to what the screen scores. `private.obligations`
  // passes null for exactly this reason.
  const schedOn = (t: TodayTask, d: string, mine: boolean) => ({
    frequencyDays: frequencyOn(versions, t.id, d, timeZone, t.frequencyDays),
    myFrequencyDays: mine ? (freqById[t.id] ?? t.myFrequencyDays) : null,
    createdOn: t.createdOn,
  });

  // The day-strip's done-marks mirror a SERVER fact — the day the streak and
  // the rollup counted — so they key on the circle's share, never on a
  // personal goal (D51). A member aiming higher must not see yesterday go
  // unmarked while their streak says they kept it. Nor may an admin raising
  // the target un-tick it (0024), which is the same revocation with a
  // different hand on the pen.
  //
  // Mirrors private.is_day_complete on all three bounds: only what was MINE
  // that day (0023), only what was DUE that day (0021), each against the target
  // THAT day asked for (0024) — and a day owing nothing is not a day kept, it
  // is skipped.
  //
  // Over `allTasks`, deliberately, not the `tasks` memo above: that one is
  // scoped to the SELECTED day, so scoring another day through it made the
  // strip's marks depend on which day happened to be selected — a task I was
  // taken off this morning would stop being required on the days I carried it.
  const dayFull = (d: string) => {
    const owed = allTasks.filter(
      (t) =>
        assignedOn(assignments, t.id, me, d, timeZone) &&
        isDueOn(schedOn(t, d, false), d),
    );
    return (
      owed.length > 0 &&
      owed.every((t) => countOn(t.id, d) >= targetOnDay(t, d))
    );
  };

  const rings = tasks.map((t) => {
    const count = countOn(t.id, date);
    // `done` = my ring is closed (my goal). `shareDone` = I have done what the
    // circle asked, which is the threshold everything shared is measured at.
    // With no personal goal the two are the same number and nothing changes.
    //
    // Both are resolved for the day being SHOWN (0024). My own bar is recovered
    // from the resolved goal — `effectiveGoal` is `greatest()`, so anything
    // above the live target is the override — and then floored at that day's
    // share, so a back-filled day aims at what it actually asked for.
    const share = targetOnDay(t, date);
    const myBar = goalOf(t) > t.target ? goalOf(t) : 0;
    const goal = Math.max(share, myBar);
    const sched = schedOn(t, date, true);
    // A task not due on the selected day is still SHOWN — hiding it would make
    // a circle whose tasks are all on cycles look empty and broken. It is
    // marked instead, with the one fact that answers "why isn't this counting":
    // how long until it comes round.
    //
    // A day BEFORE the task existed is offered NORMALLY, not marked as resting.
    // Two reasons, and the first is a bug the second only reads badly: the
    // day-strip exists to repair the past (D8/D48) and the engine credits a
    // COMPLETED log on such a day, so marking it resting removes the repair
    // affordance for every task in a brand-new circle. And the copy would be
    // incoherent anyway — "due tomorrow" printed against last Tuesday.
    const due = isDueOn(sched, date) || date < t.createdOn;
    return {
      task: t,
      count,
      goal,
      due,
      daysAway: due ? 0 : daysUntilDue(sched, date),
      done: count >= goal,
      share,
      shareDone: count >= share,
      stretched: goal > share,
    };
  });
  // Everything the headline and the CTA reason about is scoped to what is
  // actually DUE — a task that has not come round is not an unfinished ring,
  // and counting it as one would make an ordinary day read as a failing one.
  const dueRings = rings.filter((r) => r.due);
  const closed = dueRings.filter((r) => r.done).length;
  const left = dueRings.length - closed;
  const sharesLeft = dueRings.filter((r) => !r.shareDone).length;

  // Abstraction (GLANCE): one human headline that leads with the unfinished.
  // The middle case exists because the two thresholds can disagree: a member
  // who has done the circle's share but is still climbing their own goal must
  // be told they are done in the way that counts BEFORE being told what's
  // left, or a raised goal reads as a day they failed to finish.
  const glance =
    rings.length === 0
      ? "No tasks yet"
      : dueRings.length === 0
        ? `Nothing due${isToday ? " today" : ""}. Rest is part of it`
        : left === 0
          ? `All rings closed${isToday ? " today" : ""}. MashaAllah`
          : sharesLeft === 0
            ? `Your circle's share is done. ${left} ring${left === 1 ? "" : "s"} left on your own goal`
            : closed === 0
              ? "A fresh page. Start with one ring"
              : `${left} ring${left === 1 ? "" : "s"} to close`;

  // The one state that earns a mark beside the glance: everything due is done.
  // Not "nothing was due" — resting is fine, but it is not an achievement.
  const allClosed = dueRings.length > 0 && left === 0;

  // THE DAY CLOSING — the rare moment, and now the only one that gets a card
  // (owner's call). Closing one ring is frequent and gets confetti on the count
  // screen; closing the LAST one is once a day at most, so it can afford to
  // interrupt and be worth the interruption.
  //
  // FIRED ON THE TRANSITION, NEVER ON THE STATE. This is the invariant the
  // count screen learned the hard way: a member who returns to a finished day
  // must not be congratulated again, or the reward becomes something you can
  // summon and stops meaning anything. Two guards, because one is not enough:
  //
  //   the REF catches re-renders inside this mount (a refresh, a tab back), and
  //   localStorage catches a NEW mount — the member navigating here from the
  //     count screen is a fresh mount every time, which is exactly the path
  //     that closes the day, so a ref alone would re-fire on every later visit.
  //
  // Keyed by circle AND day, so tomorrow celebrates again and each circle keeps
  // its own answer. Wrapped, because a browser with site data blocked throws on
  // access rather than returning null — and a celebration is never worth a
  // blank screen. When it does throw, the ref alone still prevents a loop
  // within the mount, which is the visible failure.
  const celebratedRef = React.useRef(false);
  const wasClosedRef = React.useRef(allClosed);
  React.useEffect(() => {
    const wasClosed = wasClosedRef.current;
    wasClosedRef.current = allClosed;
    if (!isToday) {
      // Looking at a past day says nothing about today. Coming back to a day that
      // already reads as closed is not a transition.
      wasClosedRef.current = true;
      return;
    }
    if (!allClosed || celebratedRef.current) return;
    // Earned here (the last tap landed on this screen) or just before arriving
    // (the count screen left a note). Without one of those, this is someone
    // opening a day already finished, perhaps on another device: no card.
    let earned = !wasClosed;
    let already = false;
    const key = `cetele:day-closed:${groupId}:${todayISO}`;
    try {
      earned ||=
        window.sessionStorage.getItem(`cetele:ring-closed:${groupId}`) ===
        todayISO;
      already = window.localStorage.getItem(key) === "1";
    } catch {
      // Storage unavailable: fall through on what this mount saw for itself.
    }
    if (!earned) return;
    celebratedRef.current = true;
    if (already) return;
    try {
      window.localStorage.setItem(key, "1");
    } catch {
      // Best effort. A repeat tomorrow is a far smaller cost than a crash.
    }
    celebrate({
      title: "Your day is closed",
      message:
        "Every ring your circle asked of you today, done. \u201CThe most beloved deeds to Allah are those done consistently, even if small.\u201D",
    });
  }, [allClosed, isToday, groupId, todayISO, celebrate]);

  // One primary action (goal-gradient): continue the ring closest to done.
  const next = dueRings
    .filter((r) => !r.done)
    .sort((a, b) => b.count / b.goal - a.count / a.goal)[0];

  // WHERE A CLOSED RING SENDS THE MEMBER NEXT (owner's call). Closing a ring
  // now leaves the count screen on its own, so somebody has to answer "which
  // one after this" — and this screen is the only one that cheaply can. The
  // count page has the member's ONE task loaded and its own note records what a
  // single extra parallel read cost the hottest screen in the app; the answer
  // needs the whole day, which is the query already run here. So the chain is
  // stamped onto each ring's link and the count screen just follows it.
  //
  // WRAPPING, and unfinished only: from the last ring, the next open one is
  // earlier in the list, and a chain that stopped at the end would drop the
  // member on Today with rings still open. Itself excluded — it is about to be
  // closed, which is the whole reason we are choosing a successor.
  //
  // Only for TODAY. A past day is a correction, and there is no session to
  // carry forward through it.
  const chainAfter = (taskId: string): string[] => {
    if (!isToday) return [];
    const from = dueRings.findIndex((r) => r.task.id === taskId);
    return dueRings
      .slice(from + 1)
      .concat(dueRings.slice(0, Math.max(from, 0)))
      .filter((r) => !r.done && r.task.id !== taskId)
      .map((r) => r.task.id);
  };
  /** A ring's own link, carrying the day being counted and the rings after it.
   *  The WHOLE queue: carrying only the next one stopped the chain after one
   *  step, dropping the member on Today with rings still open. */
  const ringHref = (taskId: string) => {
    const params = new URLSearchParams();
    if (!isToday) params.set("date", date);
    const queue = chainAfter(taskId);
    if (queue.length > 0) params.set("next", queue.join(","));
    const qs = params.toString();
    return `${groupHref(groupId, `/count/${taskId}`)}${qs ? `?${qs}` : ""}`;
  };

  // Where a banner's "Begin today" sends you: the nearest-to-done ring, else the
  // first task. Null when the circle has no tasks yet (nothing to begin).
  const beginTask = next?.task ?? dueRings[0]?.task ?? tasks[0];
  const beginHref = beginTask ? ringHref(beginTask.id) : null;

  return (
    <Screen>
      <PageHeader
        title={
          <div>
            <p className="text-sm text-muted-foreground">Assalamu alaykum,</p>
            <h1 className="font-display text-2xl font-bold text-foreground">
              {firstName}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              {/* WHICH CIRCLE, and a way out of it. Today is where a member
                actually lives, and switching used to mean going to Group and
                using the switcher that IS its title — three taps to change
                context on the screen you are on. Quiet and secondary here: the
                h1 above is the person, not the circle.

                `onlyWhenMultiple` because a switcher with nothing to switch to
                is a control that does not work, and most members have one
                circle. It is NOT the page title here, so it can simply be
                absent — the reason /group's copy cannot do the same. */}
              <GroupSwitcher
                onlyWhenMultiple
                initialName={groupName}
                initialGroupId={groupId}
                /* lg:hidden — the desktop SIDEBAR already carries a switcher,
                 prominently. Two controls doing the same job on one screen is
                 clutter, and it makes "the group switcher" ambiguous to anyone
                 (or any test) reaching for it by name. Phones have no sidebar,
                 which is where the complaint came from. */
                className="text-sm font-medium lg:hidden"
              />
              {/* The date is the member's OWN today (useLocalToday, D34) — not the
                selected day, which the day-strip note below already names. */}
              <Eyebrow>
                <span className="lg:hidden">{fmtShortDate(todayISO)}</span>
                <span className="hidden lg:inline">
                  {fmtLongDate(todayISO)}
                </span>
              </Eyebrow>
            </div>
          </div>
        }
        /* The 🎉 that used to end this sentence was the screen's one
           celebratory mark, so it is replaced rather than just deleted — with
           the completion tick the rest of the app already uses for "met", in
           `success`. Same family as the per-task "met" chip on Group, which is
           the point: one vocabulary for done. */
        subtitle={
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            {allClosed && (
              <CheckIcon aria-hidden className="size-4 shrink-0 text-success" />
            )}
            {glance}
          </span>
        }
        action={<StreakChip current={streak} />}
      />

      {/* Day one (CET-21) or a fresh start (CET-19) — never both, and only on
          today: back-filling an old day is not a moment to re-onboard someone.
          These mount and unmount conditionally, so they ease rather than pop. */}
      <AnimatePresence initial={false}>
        {isToday && welcome && (
          <motion.div
            key="welcome"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={easeBrand(DURATION.base)}
          >
            <WelcomeCard
              groupName={groupName}
              collectivePct={collectivePct}
              beginHref={beginHref}
            />
          </motion.div>
        )}
        {isToday && !welcome && landmark && (
          <motion.div
            key="fresh-start"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={easeBrand(DURATION.base)}
          >
            <FreshStartBanner landmark={landmark} beginHref={beginHref} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Day picker — log for today, or back-fill a day that's gone by (D8). */}
      <div>
        <DayStrip
          value={date}
          onChange={setDate}
          today={todayISO}
          isDone={dayFull}
        />
        {!isToday && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Catching up on{" "}
            <span className="font-medium text-foreground">
              {fmtLongDate(date)}
            </span>{" "}
            ·{" "}
            <Button
              variant="link"
              size="inline"
              className="font-medium underline"
              onClick={() => setDate(todayISO)}
            >
              back to today
            </Button>
          </p>
        )}
      </div>

      {/* Desktop: your own work in the wide column, your circle beside it,
          rather than every block stretched across the full page. On a phone
          this is the same single stack as before. */}
      <div
        className={cn(
          "flex flex-col gap-6",
          circle.length > 1 && "lg:grid lg:grid-cols-3 lg:items-start lg:gap-8",
        )}
      >
        <div className="flex flex-col gap-6 lg:col-span-2">
          {/* Primary action — one accent CTA, the nearest-to-done ring */}
          {next && (
            <Link
              href={ringHref(next.task.id)}
              className={buttonVariants({
                variant: "accent",
                className: "w-full",
              })}
            >
              Continue {next.task.label} ·{" "}
              {/* The ring this points at is measured against MY goal, so the CTA
              must be too — otherwise the one unfinished ring is advertised as
              "100/100", which reads as already done and makes the accent action
              look like a mistake. */}
              <span className="tabular-nums">
                {next.count}/{next.goal}
              </span>
            </Link>
          )}

          {/* Rings */}
          <section>
            {/* The goals entry point lives HERE, on the heading of the rings it
            governs, rather than in the count screen's correction tray where it
            shipped first: raising your bar is an aspiration, not a fix, and a
            muted control two screens deep was one the owner could not find
            while actively looking for it. `outline` and not `accent` — the
            accent CTA above is the one primary action per view — but a real bordered
            button, because "findable" is the whole point of moving it.
            Hidden with no tasks: there is nothing to aim at yet. */}
            <SectionHeading
              action={
                // `undefined`, not `&&`: SectionHeading renders its slot whenever
                // `action != null`, and `false` passes that test — a no-task circle
                // would get an empty action div.
                tasks.length > 0 ? (
                  <Button
                    variant="tonal"
                    size="sm"
                    leadingIcon={<TargetIcon />}
                    onClick={() => setGoalsOpen(true)}
                  >
                    My goals
                  </Button>
                ) : undefined
              }
            >
              {isToday ? "Your rings today" : "Your rings"}
            </SectionHeading>
            {/* ONE list on a phone, not a stack of slabs: rings are rows of the same
            thing, and a hairline between them says so with far less ink. The
            cards come back at lg, where they sit side by side. */}
            <Grid
              as="ul"
              cols="cards"
              gap="md"
              className={cn(
                rings.length > 0 &&
                  "max-lg:gap-0 max-lg:divide-y max-lg:divide-border max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:bg-card",
              )}
            >
              {rings.map(
                ({
                  task: t,
                  count,
                  goal,
                  share,
                  due,
                  daysAway,
                  done,
                  shareDone,
                  stretched,
                }) => {
                  // NO card is singled out. One used to carry a primary glow — the
                  // ring nearest done — on a goal-gradient argument. Removed on the
                  // owner's call, and the reason is the product, not the styling:
                  // **the tasks in a cetele have no order.** Dressing one up as the
                  // next one implies a sequence that does not exist, and the member
                  // decides what to reach for. Every ring is offered equally; the
                  // rings themselves already show where the progress is.
                  const ringLink = ringHref(t.id);
                  const ringGraphic = (
                    <ProgressRing
                      value={due ? count : 0}
                      max={goal}
                      mark={due && stretched ? share : undefined}
                      size={72}
                      thickness={8}
                    >
                      {!due ? (
                        // Its own number, not a percentage: a resting ring has no
                        // progress to report and "0%" would read as a failure.
                        <span className="text-sm font-bold text-muted-foreground tabular-nums">
                          {daysAway}d
                        </span>
                      ) : done ? (
                        <CheckIcon className="size-6 text-success" />
                      ) : (
                        // Success-toned once the circle's share is in: the
                        // number is still short of MY goal, but the part that
                        // the circle and the streak are counting is finished,
                        // and a plain foreground percent would read as neither.
                        <span
                          className={cn(
                            "text-sm font-bold tabular-nums",
                            shareDone ? "text-success" : "text-foreground",
                          )}
                        >
                          {count.toLocaleString()}
                        </span>
                      )}
                    </ProgressRing>
                  );
                  const ringBody = (
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-base font-semibold text-foreground">
                        {t.label}
                      </p>
                      {/* Not truncated: the bigger ring left ~192px here and
                        "Allahumma salli ala Muhammad" needs 203, so it clipped
                        to "…humma salli ala Muhammad" — and for an RTL subtitle
                        the ellipsis lands at the START of the phrase. Clipping
                        the front off a salawat is not a tradeoff worth making
                        for one line of height; let it wrap.

                        `wrap-anywhere`, not the default: a subtitle holding a
                        URL is ONE unbroken token with no break opportunity in
                        it, so it does not wrap — it overflows this column and
                        paints across the ring to its left. `min-w-0` does not
                        help, because the token cannot be broken at all.
                        `dir`/`lang` resolve from the text (lib/text-direction).
                      */}
                      {t.subtitle && (
                        <p
                          className="text-sm wrap-anywhere text-muted-foreground"
                          dir="auto"
                          lang={langOf(t.subtitle)}
                        >
                          {t.subtitle}
                        </p>
                      )}
                      {due ? (
                        <>
                          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                            {count.toLocaleString()} / {goal.toLocaleString()}
                            {stretched && (
                              <span className="ms-1.5 tabular-nums">
                                · circle&rsquo;s share {share.toLocaleString()}
                              </span>
                            )}
                          </p>
                        </>
                      ) : (
                        // No bar at all. An empty progress bar on a task that was
                        // never asked for today reads as "you are behind"; the
                        // schedule is the fact here, not the absent progress.
                        <p className="mt-1.5 text-xs font-medium text-muted-foreground">
                          {dueLabel(daysAway)}
                          <span className="ms-1.5 font-normal">
                            ·{" "}
                            {frequencyLabel(
                              t.myFrequencyDays ?? t.frequencyDays,
                            ).toLowerCase()}
                          </span>
                        </p>
                      )}
                    </div>
                  );
                  return (
                    <li key={t.id}>
                      {/* A resting task keeps its full card and stays tappable —
                    counting ahead is welcome, and the engine only claims a day
                    once you COMPLETE it, so nothing is risked by starting
                    early. It is marked by a dashed edge and a muted surface
                    (structure, not colour: the intensity ramp stays reserved
                    for progress) plus the one fact that answers "why is this
                    not counting" — when it next comes round. */}
                      {/* TODAY'S RINGS COUNT WHERE THEY ARE (owner's call). Going into the count
                      screen and back out for every ring took too long, so the ring
                      adds one and the name still opens the full screen. A closed
                      ring goes inert rather than opening anything, so a fast extra
                      tap can't overshoot or throw the member onto another screen.
                      Past days and resting rings keep the whole card as a link. */}
                      {isToday && due ? (
                        <div
                          className={cn(
                            cardVariants({ padding: "compact" }),
                            "flex items-center gap-2 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent",
                          )}
                        >
                          {done ? (
                            <span className="shrink-0">{ringGraphic}</span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Add one to ${t.label}. ${count.toLocaleString()} of ${goal.toLocaleString()}`}
                              onClick={() => {
                                hapticTick();
                                const crossed = milestoneCrossed(
                                  count,
                                  count + 1,
                                  share,
                                  goal,
                                );
                                quick.tap(t.id, date, crossed === "goal");
                                if (crossed) {
                                  playComplete();
                                  celebrate({ confettiOnly: true });
                                }
                                if (crossed === "goal") hapticCelebrate();
                              }}
                              className="relative shrink-0 cursor-pointer touch-manipulation rounded-full transition-transform duration-[var(--duration-fast)] ease-[var(--ease-brand)] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 motion-reduce:transform-none"
                            >
                              {ringGraphic}
                              {/* Says the ring is a button, without words on every row. */}
                              <span
                                aria-hidden
                                className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"
                              >
                                <PlusIcon className="size-3.5" />
                              </span>
                            </button>
                          )}
                          <Link
                            href={ringLink}
                            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl p-2 transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover active:bg-surface-active"
                          >
                            {ringBody}
                            <ChevronRightIcon
                              aria-hidden
                              className="size-5 shrink-0 text-muted-foreground"
                            />
                          </Link>
                        </div>
                      ) : (
                        <Link
                          href={ringLink}
                          className={cn(
                            cardVariants({ padding: "compact" }),
                            "flex items-center gap-4 transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover active:bg-surface-active max-lg:rounded-none max-lg:border-0",
                            due && "max-lg:bg-transparent",
                            // The BORDER does the work, not the fill. v1 used
                            // `bg-muted/40`, which composited to 1.01:1 against the
                            // page with a 1.23:1 edge — the card vanished. A recessed
                            // surface should be quiet; what makes it legible as a
                            // *thing* is a boundary at the 3:1 non-text floor.
                            !due && "border-dashed border-outline bg-muted",
                          )}
                        >
                          {ringGraphic}
                          {ringBody}
                          <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
                        </Link>
                      )}
                    </li>
                  );
                },
              )}
              {quick.error && (
                <li role="alert" className="p-3 text-sm text-danger">
                  {quick.error}
                </li>
              )}
              {rings.length === 0 && (
                <li className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                  No tasks yet. The group&rsquo;s admin sets the shared list
                  under{" "}
                  <Link
                    href={groupHref(groupId, "/group/manage")}
                    className="font-medium text-primary underline"
                  >
                    Manage
                  </Link>
                  .
                </li>
              )}
            </Grid>
            {isToday && dueRings.some((r) => !r.done) && (
              <p className="mt-2.5 text-xs text-muted-foreground">
                Tap a ring to add one. Tap its name for the full counter.
              </p>
            )}
            {isToday && tasks.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                Your circle is{" "}
                <span className="font-medium text-foreground tabular-nums">
                  {collectivePct}%
                </span>{" "}
                toward today&apos;s goal.
              </p>
            )}
          </section>

          {/* Camps and halaqahs (D80): one actionable line, below the rings so it
          never moves what the thumb is about to tap, and only on today. It
          fetches after paint and renders nothing on most days. */}
          {isToday && <UpNextCard />}
          {/* Shared khatms (D89): the same rules, and the same silence on most
            days. A juz you owe, or a khatm you started that is still going. */}
          {isToday && <KhatmTodayCard />}
          {/* A dhikr goal or group khatm from the member's branches (D91). */}
          {isToday && <BranchItemsTodayCard />}
        </div>

        {/* Your circle today — the accountability glance, now with the one-tap
          encouragement (CET-18) under anyone who has closed every ring. */}
        {circle.length > 1 && (
          <section>
            <SectionHeading
              action={
                cheersForMe > 0 ? (
                  /* The same hands the Dua reaction is drawn with — this line
                   counts those taps, so it should be marked with the thing
                   being counted rather than a second, unrelated glyph. */
                  <span className="flex items-center gap-1">
                    <HandsIcon aria-hidden className="size-3.5 shrink-0" />
                    you received {cheersForMe} today
                  </span>
                ) : undefined
              }
            >
              Your circle today
            </SectionHeading>
            <ul className="flex flex-col gap-1.5">
              {circle.map((m) => (
                <li
                  key={m.userId}
                  className="rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm"
                >
                  {/* Flat by design: these rows don't navigate, so they get no
                    hover lift (§B.5 — a lift implies a click that isn't there). */}
                  <div className="flex items-center gap-3">
                    <Avatar size="sm" name={m.name} />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">
                        {m.name}
                        {m.isMe && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            (you)
                          </span>
                        )}
                      </span>
                      <ProgressBar
                        value={m.closed}
                        max={m.total || 1}
                        tone={m.done ? "success" : "primary"}
                        className="mt-1.5 h-1.5"
                      />
                    </div>
                    {m.done ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-success">
                        <CheckIcon className="size-4" /> all rings closed
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {m.closed}/{m.total} rings
                      </span>
                    )}
                  </div>
                  {/* You cheer a peer who finished — never yourself (the RPC
                    refuses a self-reaction; don't offer the affordance). */}
                  {m.done && !m.isMe && (
                    <div className="mt-2">
                      <PeerReactions
                        groupId={groupId}
                        toUserId={m.userId}
                        toName={m.name}
                        tally={m.tally}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* The way to START a shared khatm (D89), since it is not a tab. Quiet
          and last, so it never competes with the day's dhikr. */}
        <Link
          href="/khatms/new"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 self-center rounded-md px-3 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <BookIcon aria-hidden className="size-4" />
          Start a shared khatm
        </Link>
      </div>

      {/* Every goal in THIS circle, edited together (D51). Reconciles from each
          write's own return — the effective target after the raise-only rule
          has been applied server-side — so a value at or below the circle's
          share visibly snaps back to the circle's number instead of silently
          doing nothing. */}
      <GoalsDialog
        open={goalsOpen}
        onClose={() => setGoalsOpen(false)}
        groupId={groupId}
        groupName={groupName}
        linkCandidates={linkCandidates}
        tasks={tasks.map((t) => ({
          id: t.id,
          label: t.label,
          target: t.target,
          goal: goalOf(t),
          frequencyDays: t.frequencyDays,
          myFrequencyDays: freqById[t.id] ?? t.myFrequencyDays,
          links: t.links,
          linkSuggestion: t.linkSuggestion,
          personal: t.personal,
          subtitle: t.subtitle,
        }))}
        onSaved={(saved) => setGoalById((g) => ({ ...g, ...saved }))}
        onFrequencySaved={(saved) => setFreqById((f) => ({ ...f, ...saved }))}
      />
    </Screen>
  );
}

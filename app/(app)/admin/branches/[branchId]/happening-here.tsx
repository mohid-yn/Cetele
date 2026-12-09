import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { SectionHeading } from "@/components/app/section-heading";
import { ChevronRightIcon } from "@/components/app/icons";
import { clock, formatWhen, WEEKDAY_NAMES } from "@/lib/events";
import { formatCompact, goalPercent } from "@/lib/branch-goal";

/** A khatm or dhikr goal posted here (0049, D91). */
export type SharedItem = {
  kind: "khatm" | "goal";
  code: string;
  title: string;
  /** Juz read, or taps so far. */
  done: number;
  /** Juz in all, or the target. */
  total: number;
  closed: boolean;
};

export type ReachItem = {
  kind: "roadmap" | "series" | "camp";
  id: string;
  title: string;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string | null;
  weekday: number | null;
  startTime: string | null;
  fromBranchName: string;
  inherited: boolean;
};

/**
 * HAPPENING HERE (D85): this branch's own camps, weekly halaqahs and roadmaps,
 * one list, soonest camp first. What reaches it from a branch above is not
 * badged row by row: it is one quiet line at the foot ("Also here from Youth
 * Nexus: Summer Camp"), because it is context, not something to act on here.
 *
 * A camp or halaqah row opens the EVENT'S OWN SCREEN, the same one the Events
 * tab opens: polls, questions, who is coming and Edit all live there. A
 * halaqah opens its next week (polls belong to a week); with none coming it
 * falls back to the series editor.
 *
 * Roadmaps are placed from the "Add roadmap" tile at the top of the page,
 * beside New camp and Weekly halaqah; this list only shows what is here.
 */
export function HappeningHere({
  branchId,
  circles,
  items,
  nextSession,
  shared,
}: {
  branchId: string;
  circles: number;
  items: ReachItem[];
  /** Series id → its next upcoming week's event id. */
  nextSession: Map<string, string>;
  shared: SharedItem[];
}) {
  const hrefFor = (r: ReachItem) => {
    if (r.kind === "camp") return `/events/${r.id}?from=${branchId}`;
    if (r.kind === "series") {
      const next = nextSession.get(r.id);
      return next
        ? `/events/${next}?from=${branchId}`
        : `/admin/events/series/${r.id}`;
    }
    return `/programme/${r.id}`;
  };
  const own = items.filter((i) => !i.inherited);
  const camps = own
    .filter((i) => i.kind === "camp")
    .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
  const series = own.filter((i) => i.kind === "series");
  const maps = own.filter((i) => i.kind === "roadmap");
  const rows = [...camps, ...series, ...maps];

  // From above, grouped by the branch it comes from, nearest first as
  // `branch_reach` returns them; a roadmap set on two levels is named once.
  const above = new Map<string, string[]>();
  for (const i of items.filter((x) => x.inherited)) {
    const list = above.get(i.fromBranchName) ?? [];
    if (!list.includes(i.title)) list.push(i.title);
    above.set(i.fromBranchName, list);
  }

  return (
    <section>
      <SectionHeading>Happening here</SectionHeading>
      <Card className="overflow-hidden">
        {rows.length > 0 || shared.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r) => (
              <li key={`${r.kind}-${r.id}`}>
                <Link
                  href={hrefFor(r)}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {r.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {describe(r, circles)}
                    </span>
                  </span>
                  {(r.status === "draft" || r.status === "off") && (
                    <Badge variant="outline" size="sm">
                      {r.status === "off" ? "Off" : "Draft"}
                    </Badge>
                  )}
                  {r.status === "cancelled" && (
                    <Badge variant="danger" size="sm">
                      Cancelled
                    </Badge>
                  )}
                  <ChevronRightIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
            {shared.map((s) => (
              <li key={`${s.kind}-${s.code}`}>
                <Link
                  href={s.kind === "goal" ? `/goal/${s.code}` : `/k/${s.code}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {s.title}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {s.kind === "goal"
                        ? `Dhikr goal · ${formatCompact(s.done)} of ${formatCompact(s.total)} · ${goalPercent(s.done, s.total)}%`
                        : `Group khatm · ${s.done} of ${s.total} juz read`}
                    </span>
                  </span>
                  {s.closed && (
                    <Badge variant="outline" size="sm">
                      {s.kind === "goal" && s.done >= s.total
                        ? "Reached"
                        : "Closed"}
                    </Badge>
                  )}
                  <ChevronRightIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">
            Nothing posted here yet.
          </p>
        )}
        {[...above].map(([from, titles]) => (
          <p
            key={from}
            className="border-t border-border bg-background px-4 py-2.5 text-xs text-muted-foreground"
          >
            Also here from {from}: {titles.join(", ")}
          </p>
        ))}
      </Card>
    </section>
  );
}

function describe(r: ReachItem, circles: number): string {
  if (r.kind === "camp")
    return `Camp · ${formatWhen(r.startsAt!, r.endsAt!, r.timezone ?? "UTC")}`;
  if (r.kind === "series") {
    const [h, m] = (r.startTime ?? "0:0").split(":").map(Number);
    return `Halaqah · ${WEEKDAY_NAMES[r.weekday ?? 0]}s at ${clock(h, m)}`;
  }
  return `Roadmap · ${circles === 1 ? "the circle here follows" : `all ${circles} circles follow`}`;
}

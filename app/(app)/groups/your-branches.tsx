import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { SectionHeading } from "@/components/app/section-heading";
import {
  BranchesIcon,
  CalendarIcon,
  ChevronRightIcon,
} from "@/components/app/icons";
import { formatWhen } from "@/lib/events";
import { subtreeCircleCounts } from "@/lib/reach";
import type { TreeBranch } from "../admin/steward";
import { NewBranchButton } from "../admin/branches/new-branch";
import { ArchivedList } from "../admin/branches/archived-list";

export type LedCamp = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  branch_name: string;
  status: string;
  going: number;
};

/**
 * The branches someone runs, on Groups (D90). This was its own screen,
 * `/admin/branches`, which listed the same places as Groups' "You run": two
 * pages for one list. Now Groups is the one home, branches above circles.
 *
 *   1. COMING UP: the next camps the viewer runs, the most time-bound thing.
 *   2. BRANCHES: only the top of the tree, as folders (D85). Open one to post
 *      inside it and to open the branches inside it in turn.
 */
export function YourBranches({
  tree,
  camps,
  isOrganiser,
}: {
  tree: TreeBranch[];
  camps: LedCamp[];
  isOrganiser: boolean;
}) {
  const tops = tree.filter((b) => b.depth === 0 && b.live);
  const archivedTops = tree.filter((b) => b.depth === 0 && b.archived);
  if (!isOrganiser && tops.length === 0 && archivedTops.length === 0)
    return null;

  const reach = subtreeCircleCounts(tree.filter((b) => b.live));
  const inside = (id: string) =>
    tree.filter((b) => b.parentId === id && b.live).length;
  // Requests anywhere under a top branch, so the folder says it needs a look.
  const waitingUnder = (id: string): number => {
    const own = tree.find((b) => b.id === id)?.pending ?? 0;
    return (
      own +
      tree
        .filter((b) => b.parentId === id)
        .reduce((n, c) => n + waitingUnder(c.id), 0)
    );
  };

  return (
    <>
      {camps.length > 0 && (
        <section>
          <SectionHeading>Coming up</SectionHeading>
          <Card className="overflow-hidden">
            <ul className="flex flex-col divide-y divide-border">
              {camps.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/events/${e.id}`}
                    className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-hover"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-100 text-accent-800">
                      <CalendarIcon aria-hidden className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {e.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {formatWhen(e.starts_at, e.ends_at, e.timezone)} ·{" "}
                        {e.branch_name}
                      </span>
                    </span>
                    {e.status === "draft" ? (
                      <Badge variant="warning" size="sm">
                        Draft
                      </Badge>
                    ) : (
                      <Badge variant="success" size="sm">
                        {e.going} going
                      </Badge>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section>
        <SectionHeading
          action={
            isOrganiser ? (
              <NewBranchButton parentId={null} label="New organisation" />
            ) : undefined
          }
        >
          Branches
        </SectionHeading>
        {tops.length > 0 ? (
          <Card className="overflow-hidden">
            <ul className="flex flex-col divide-y divide-border">
              {tops.map((b) => {
                const kids = inside(b.id);
                const circles = reach.get(b.id) ?? 0;
                const waiting = waitingUnder(b.id);
                return (
                  <li key={b.id}>
                    <Link
                      href={`/admin/branches/${b.id}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-100 text-primary-800">
                        <BranchesIcon aria-hidden className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-foreground">
                          {b.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {kids > 0 &&
                            `${kids} ${kids === 1 ? "branch" : "branches"} inside · `}
                          {circles} {circles === 1 ? "circle" : "circles"}
                        </span>
                      </span>
                      {waiting > 0 && (
                        <Badge variant="accent" size="sm">
                          {waiting} waiting
                        </Badge>
                      )}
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
        ) : (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            {isOrganiser
              ? "No branches yet. Start with your organisation, then add the places inside it."
              : "You run no branches at the moment."}
          </Card>
        )}
        <div className="mt-2">
          <ArchivedList branches={archivedTops} />
        </div>
      </section>
    </>
  );
}

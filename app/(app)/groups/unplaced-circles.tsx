"use client";

import * as React from "react";
import { Button, Card, Dialog, Field } from "@/components/ui";
import { SectionHeading } from "@/components/app/section-heading";
import { UsersIcon } from "@/components/app/icons";
import { selectCls } from "@/components/app/role-toggle";
import { useAction } from "@/lib/use-action";
import { placeCircle } from "../admin/branches/actions";
import type { Destination } from "../admin/branches/destinations";

export type UnplacedCircle = {
  groupId: string;
  name: string;
  members: number;
  requestedId: string | null;
  requestedName: string | null;
};

/** Below this many members a circle is most likely personal or a test. */
const SMALL = 3;

/**
 * Circles in no branch, for organisers (D92). Camps, halaqahs, branch khatms
 * and goals reach a circle only through its branch, so these hear about none
 * of them. Each can be placed straight into a branch; a circle that already
 * asked for one has that branch picked for it.
 *
 * Small circles (fewer than three people) are folded away: they are mostly
 * someone's own or a test, and listing them first would bury the real ones.
 */
export function UnplacedCircles({
  circles,
  destinations,
}: {
  circles: UnplacedCircle[];
  destinations: Destination[];
}) {
  const [showSmall, setShowSmall] = React.useState(false);
  const [placing, setPlacing] = React.useState<UnplacedCircle | null>(null);
  if (circles.length === 0) return null;

  const real = circles.filter((c) => c.members >= SMALL);
  const small = circles.filter((c) => c.members < SMALL);
  const shown = showSmall ? [...real, ...small] : real;

  return (
    <section>
      <SectionHeading action={`${circles.length}`}>
        Not in a branch
      </SectionHeading>
      <p className="mb-2 text-xs text-muted-foreground">
        Camps, halaqahs, khatms and dhikr goals reach a circle through its
        branch, so these hear about none of them.
      </p>
      {shown.length > 0 && (
        <Card className="overflow-hidden">
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((c) => (
              <li
                key={c.groupId}
                className="flex min-h-16 items-center gap-3 px-4 py-3"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                  <UsersIcon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {c.name}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    {c.members} {c.members === 1 ? "member" : "members"}
                    {c.requestedName && (
                      <span className="font-medium text-accent-800">
                        · asked for {c.requestedName}
                      </span>
                    )}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="tonal"
                  onClick={() => setPlacing(c)}
                  aria-label={`Place ${c.name} in a branch`}
                >
                  Place in…
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {small.length > 0 && (
        <button
          type="button"
          onClick={() => setShowSmall((v) => !v)}
          className="mt-1 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {showSmall
            ? "Hide small circles"
            : `Show ${small.length} small ${small.length === 1 ? "circle" : "circles"} (under ${SMALL} people)`}
        </button>
      )}

      <PlaceDialog
        key={placing?.groupId ?? "none"}
        circle={placing}
        destinations={destinations}
        onClose={() => setPlacing(null)}
      />
    </section>
  );
}

function PlaceDialog({
  circle,
  destinations,
  onClose,
}: {
  circle: UnplacedCircle | null;
  destinations: Destination[];
  onClose: () => void;
}) {
  // Starts on the branch the circle asked for, when it is one we can place it
  // in. The dialog is keyed by circle, so this runs fresh for each one.
  const [to, setTo] = React.useState(() => {
    const asked = circle?.requestedId ?? "";
    return destinations.some((d) => d.id === asked) ? asked : "";
  });
  const act = useAction();

  return (
    <Dialog
      open={circle !== null}
      onClose={onClose}
      title={circle ? `Place ${circle.name}` : "Place circle"}
      description="It starts hearing about that branch's camps, halaqahs, khatms and dhikr goals, and any roadmap applied there. Its members and their dhikr are not affected."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!to || act.pending}
            onClick={() =>
              circle &&
              void act.run(() => placeCircle(circle.groupId, to), onClose)
            }
          >
            {act.pending ? "Placing…" : "Place"}
          </Button>
        </>
      }
    >
      <Field label="In" htmlFor="place-circle-in">
        <select
          id="place-circle-in"
          className={selectCls + " w-full"}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        >
          <option value="">Choose a branch…</option>
          {destinations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </Field>
      {act.error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {act.error}
        </p>
      )}
    </Dialog>
  );
}

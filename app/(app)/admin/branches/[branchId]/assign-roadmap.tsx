"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog } from "@/components/ui";
import { FlagIcon } from "@/components/app/icons";
import { tileClass } from "./tile";
import { usePropState } from "@/lib/use-prop-state";
import { setBranchOnRoadmap } from "@/app/(app)/programme/[roadmapId]/authoring-actions";

/**
 * Assign roadmaps to THIS branch (D81, D82), from the branch's own page. The
 * same switch as the roadmap editor's "Who follows" tab, seen from the other
 * side, so an organiser can work from whichever end they are standing at.
 *
 * It is a TILE beside New camp and Weekly halaqah, not a link in a heading:
 * as a small "+ Roadmap" it went unfound and organisers assigned circle by
 * circle instead. It picks from EXISTING roadmaps; nothing is built per branch.
 */
export function AssignRoadmap({
  branchId,
  branchName,
  circles,
  roadmaps: initial,
  className,
}: {
  branchId: string;
  branchName: string;
  /** Circles in this branch and every branch inside it. */
  circles: number;
  roadmaps: { id: string; name: string; published: boolean; here: boolean }[];
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [roadmaps, setRoadmaps] = usePropState(initial);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const applied = roadmaps.filter((r) => r.here).length;
  const hint =
    applied === 0
      ? "pick from existing, branch-wide"
      : `${applied} applied here · change`;

  const toggle = async (id: string, next: boolean) => {
    setBusy(id);
    setError(null);
    setRoadmaps((list) =>
      list.map((r) => (r.id === id ? { ...r, here: next } : r)),
    );
    const res = await setBranchOnRoadmap(id, branchId, next);
    setBusy(null);
    if (res.error) {
      setRoadmaps((list) =>
        list.map((r) => (r.id === id ? { ...r, here: !next } : r)),
      );
      setError(res.error);
      return;
    }
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={tileClass("quiet", className)}
      >
        <span className="flex items-center gap-1 text-sm font-bold">
          <FlagIcon aria-hidden className="size-4" />
          Add roadmap
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {hint}
        </span>
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Roadmaps for ${branchName}`}
        description={`All ${circles} ${circles === 1 ? "circle" : "circles"} here follow it, and any circle that joins later.`}
        footer={
          <Button variant="primary" onClick={() => setOpen(false)}>
            Done
          </Button>
        }
      >
        {roadmaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No roadmaps yet. Build one in Roadmaps first.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {roadmaps.map((r) => (
              <li key={r.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    checked={r.here}
                    // A draft can't be followed yet (D77); one already here
                    // can still be taken off.
                    disabled={busy !== null || (!r.published && !r.here)}
                    onChange={() => void toggle(r.id, !r.here)}
                  />
                  <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                    {r.name}
                  </span>
                  {!r.published && (
                    <Badge variant="outline" size="sm">
                      Draft · publish first
                    </Badge>
                  )}
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
      </Dialog>
    </>
  );
}

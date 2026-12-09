import Link from "next/link";
import { redirect } from "next/navigation";
import { Screen } from "@/components/ui";
import { ArrowLeftIcon, PlusIcon, SettingsIcon } from "@/components/app/icons";
import { q } from "@/lib/db-log";
import { subtreeCircleCounts } from "@/lib/reach";
import { loadStewardTree, requireSteward } from "../../steward";
import { BranchDetail } from "./branch-detail";
import { HappeningHere, type ReachItem } from "./happening-here";
import { AssignRoadmap } from "./assign-roadmap";
import { tileClass, type TileTone } from "./tile";
import { ArchivedList } from "../archived-list";
import { RestoreBranchButton } from "./restore-branch";
import { branchDestinations } from "../destinations";

/**
 * One branch, as a FOLDER (D79, D85). Everything happening in this place is
 * on this page, and anything started from here goes here: the two create
 * buttons carry the branch, so no form ever asks "which branch?". The only way
 * up is a one-level back link; the branches inside are folders you open.
 *
 * A steward learns each circle's NAME and SIZE and nothing else (D27).
 */
export default async function BranchPage({
  params,
}: {
  params: Promise<{ branchId: string }>;
}) {
  const { branchId } = await params;
  const { supabase, isOrganiser } = await requireSteward();
  const tree = await loadStewardTree(supabase);
  const branch = tree.find((b) => b.id === branchId);
  if (!branch) redirect("/groups");

  const [
    { data: circleRows },
    { data: reachRows },
    { data: roadmapRows },
    { data: sharedRows },
  ] = await Promise.all([
    q("branch.circles", supabase.rpc("branch_circles", { p_branch: branchId })),
    q(
      "branch.reach (0046)",
      supabase.rpc("branch_reach", { p_branch: branchId }),
    ),
    // The organiser's "add a roadmap" sheet lists every roadmap.
    isOrganiser
      ? q(
          "branch.roadmaps",
          supabase
            .from("roadmaps")
            .select("id, name, published")
            .order("starts_on", { ascending: false }),
        )
      : Promise.resolve({
          data: [] as { id: string; name: string; published: boolean }[],
        }),
    // Khatms and dhikr goals posted here (0049, D91).
    q(
      "branch.shared items (0049)",
      supabase.rpc("branch_shared_items", { p_branch: branchId }),
    ),
  ]);

  const parent = tree.find((b) => b.id === branch.parentId);
  // "Back" from a top branch is Groups, where branches are listed (D90).
  // Archived branches (D87) leave the folders for a quiet list at the foot.
  const children = tree.filter((b) => b.parentId === branchId && b.live);
  const archivedChildren = tree.filter(
    (b) => b.parentId === branchId && b.archived,
  );
  const liveCounts = subtreeCircleCounts(tree.filter((b) => b.live));
  const circles = liveCounts.get(branchId) ?? 0;
  // Who may restore: whoever may archive it, i.e. the admins above (0047).
  const canRehome = isOrganiser || Boolean(parent);
  // Where a circle here can be moved to: any other live branch the viewer runs.
  const destinations = branchDestinations(tree, branchId);

  const reach: ReachItem[] = (reachRows ?? []).map((r) => ({
    kind: r.kind as ReachItem["kind"],
    id: r.id,
    title: r.title,
    status: r.status,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    timezone: r.timezone,
    weekday: r.weekday,
    startTime: r.start_time,
    fromBranchName: r.from_branch_name,
    inherited: r.inherited,
  }));
  // Each halaqah row opens its next week, where polls and questions live.
  const seriesIds = reach
    .filter((r) => r.kind === "series" && !r.inherited)
    .map((r) => r.id);
  const { data: sessionRows } =
    seriesIds.length > 0
      ? await q(
          "branch.next sessions",
          supabase
            .from("events")
            .select("id, series_id, starts_at")
            .in("series_id", seriesIds)
            .gt("ends_at", new Date().toISOString())
            .order("starts_at"),
        )
      : { data: [] as { id: string; series_id: string | null }[] };
  const nextSession = new Map<string, string>();
  for (const e of sessionRows ?? [])
    if (e.series_id && !nextSession.has(e.series_id))
      nextSession.set(e.series_id, e.id);

  const assignedHere = new Set(
    reach.filter((r) => r.kind === "roadmap" && !r.inherited).map((r) => r.id),
  );
  const roadmapChoices = (roadmapRows ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    published: r.published,
    here: assignedHere.has(r.id),
  }));
  const reaches = `reaches ${circles} ${circles === 1 ? "circle" : "circles"}`;

  return (
    <Screen>
      <Link
        href={parent ? `/admin/branches/${parent.id}` : "/groups"}
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon aria-hidden className="size-4" />
        {parent ? parent.name : "Groups"}
      </Link>

      <div className="-mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold wrap-anywhere text-foreground">
            {branch.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {circles} {circles === 1 ? "circle" : "circles"}
            {children.length > 0 &&
              ` · ${children.length} ${children.length === 1 ? "branch" : "branches"} inside`}
          </p>
        </div>
        <Link
          href={`/admin/branches/${branchId}/settings`}
          aria-label={`${branch.name} settings`}
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground hover:text-foreground"
        >
          <SettingsIcon aria-hidden className="size-5" />
        </Link>
      </div>

      {!branch.live && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
          <p className="text-sm text-foreground">
            {branch.archived
              ? "Archived. It reaches no circles and is hidden from pickers."
              : "Inside an archived branch, so it reaches no circles."}
          </p>
          {branch.archived && canRehome && (
            <RestoreBranchButton branchId={branch.id} />
          )}
        </div>
      )}

      <BranchDetail
        branch={{ id: branch.id, name: branch.name, parentId: branch.parentId }}
        subBranches={children.map((c) => ({
          id: c.id,
          name: c.name,
          circles: liveCounts.get(c.id) ?? 0,
          pending: c.pending,
        }))}
        circles={(circleRows ?? []).map((c) => ({
          groupId: c.group_id,
          name: c.name,
          members: c.members,
          pending: c.pending,
        }))}
        destinations={destinations}
        lead={
          branch.live && (
            <div className="grid grid-cols-2 gap-2">
              <CreateTile
                href={`/admin/events/new?branch=${branchId}`}
                label="New camp"
                hint={reaches}
                tone="accent"
              />
              <CreateTile
                href={`/admin/events/series/new?branch=${branchId}`}
                label="Weekly halaqah"
                hint={reaches}
                tone="primary"
              />
              <CreateTile
                href={`/admin/events/khatm/new?branch=${branchId}`}
                label="Group khatm"
                hint="each reads a juz"
                tone="quiet"
              />
              <CreateTile
                href={`/admin/events/goal/new?branch=${branchId}`}
                label="Dhikr goal"
                hint="count to a target"
                tone="quiet"
              />
              {/* Organisers only (D81): apply an existing roadmap to every circle
              here. Full width, under the four things a branch posts. */}
              {isOrganiser && (
                <AssignRoadmap
                  branchId={branch.id}
                  branchName={branch.name}
                  circles={circles}
                  roadmaps={roadmapChoices}
                  className="col-span-2"
                />
              )}
            </div>
          )
        }
        happening={
          <HappeningHere
            branchId={branch.id}
            circles={circles}
            items={reach}
            nextSession={nextSession}
            shared={(sharedRows ?? []).map((s) => ({
              kind: s.kind === "goal" ? "goal" : "khatm",
              code: s.code,
              title: s.title,
              done: Number(s.done),
              total: Number(s.total),
              closed: s.closed,
            }))}
          />
        }
      />

      <ArchivedList branches={archivedChildren} />
    </Screen>
  );
}

function CreateTile({
  href,
  label,
  hint,
  tone,
}: {
  href: string;
  label: string;
  hint: string;
  tone: TileTone;
}) {
  return (
    <Link href={href} className={tileClass(tone)}>
      <span className="flex items-center gap-1 text-sm font-bold">
        <PlusIcon aria-hidden className="size-4" />
        {label}
      </span>
      <span className="text-xs font-medium">{hint}</span>
    </Link>
  );
}

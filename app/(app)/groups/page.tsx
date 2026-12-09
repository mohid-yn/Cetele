import { UnplacedCircles, type UnplacedCircle } from "./unplaced-circles";
import { branchDestinations } from "../admin/branches/destinations";
import Link from "next/link";
import { Card, buttonVariants } from "@/components/ui";
import { PageHeader } from "@/components/app/page-header";
import { SectionHeading } from "@/components/app/section-heading";
import { UsersIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/server";
import { q } from "@/lib/db-log";
import { groupHref } from "@/lib/group-href";
import { NewGroupButton } from "./new-group";
import { JoinByCode } from "./join-by-code";
import { YourBranches, type LedCamp } from "./your-branches";
import type { TreeBranch } from "../admin/steward";

/**
 * Groups home — the Drive-style "My Drive" for circles (D26), and since D90
 * the one home for the BRANCHES someone runs too (they had a screen of their
 * own, which listed the same places twice). First screen
 * served from the real database (M1): your memberships, grouped by role.
 * Manage (M2) sets the active-group cookie and opens the real manage screen;
 * invite links live there (D34/D35 — per-invite codes, not a group code).
 */
export default async function GroupsHomePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const me = data?.claims.sub;

  const [{ data: rows }, { data: running }, { data: viewer }, { data: led }] =
    await Promise.all([
      q(
        "groups.memberships (mine + counts)",
        supabase
          .from("memberships")
          .select("role, groups(id, name, memberships(count))")
          .eq("user_id", me ?? "")
          .order("role"),
      ),
      // A super admin is deliberately in NO circle (D27), and the empty state
      // below must not tell them to start their first one. Their tools are in
      // the administration workspace, not on this screen (D74).
      // The places this person runs (D86), listed above their circles like the
      // switcher's "You run": the picker is where someone chooses a space.
      q("groups.places I run", supabase.rpc("my_steward_tree")),
      q(
        "groups.viewer (is_super_admin)",
        supabase
          .from("profiles")
          .select("is_super_admin")
          .eq("id", me ?? "")
          .maybeSingle(),
      ),
      // "Coming up": the next camps in places this person runs.
      q("groups.events_i_lead", supabase.rpc("events_i_lead")),
    ]);

  const isSuperAdmin = viewer?.is_super_admin ?? false;
  // Circles in no branch (D92): organisers only, so asked only for them.
  const { data: loose } = isSuperAdmin
    ? await q("groups.unplaced_circles", supabase.rpc("unplaced_circles"))
    : { data: null };
  const tree: TreeBranch[] = (running ?? []).map((b) => ({
    id: b.id,
    parentId: b.parent_id,
    name: b.name,
    depth: b.depth,
    circles: b.circles,
    pending: b.pending,
    direct: b.direct,
    archived: b.archived,
    live: b.live,
  }));
  const camps: LedCamp[] = (led ?? [])
    .filter((e) => e.kind === "camp" && e.status !== "cancelled")
    .slice(0, 3);
  const runsAnything = isSuperAdmin || tree.length > 0;
  const unplaced: UnplacedCircle[] = (loose ?? []).map((c) => ({
    groupId: c.group_id,
    name: c.name,
    members: c.members,
    requestedId: c.requested_branch_id,
    requestedName: c.requested_branch_name,
  }));
  const branches = runsAnything && (
    <>
      <YourBranches tree={tree} camps={camps} isOrganiser={isSuperAdmin} />
      {isSuperAdmin && (
        <UnplacedCircles
          circles={unplaced}
          destinations={branchDestinations(tree, "")}
        />
      )}
    </>
  );

  const mine = (rows ?? []).filter((r) => r.groups != null);
  const owned = mine.filter((r) => r.role === "owner");
  const shared = mine.filter((r) => r.role === "admin");
  const memberOf = mine.filter((r) => r.role === "member");

  const GroupCard = ({ row }: { row: (typeof mine)[number] }) => {
    const g = row.groups!;
    const members = g.memberships?.[0]?.count ?? 0;
    const canManage = row.role === "owner" || row.role === "admin";
    return (
      <Card className="flex items-center gap-1 p-1.5">
        {/* Tap the card to open this circle (any role) — prefetched. */}
        <Link
          href={groupHref(g.id, "/today")}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
        >
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <UsersIcon className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold wrap-anywhere text-foreground">
              {g.name}
            </p>
            {/* The role lives on this line so it doesn't cut the circle's name
                short, and it isn't rose, which is kept for earned moments. */}
            <p className="text-xs text-muted-foreground">
              {row.role === "owner" && "Owner · "}
              {row.role === "admin" && "Admin · "}
              {members} {members === 1 ? "member" : "members"}
            </p>
          </div>
        </Link>
        {canManage && (
          <Link
            href={groupHref(g.id, "/group/manage")}
            className={buttonVariants({
              variant: "tonal",
              size: "sm",
              className: "mr-1.5",
            })}
          >
            Manage
          </Link>
        )}
      </Card>
    );
  };

  // A group-only app: with no circle at all, /groups is the front door — for a
  // brand-new member AND for anyone who just left/deleted their last circle. So
  // it welcomes rather than showing an empty list.
  const noGroups = mine.length === 0;

  // Someone who runs branches has a page to show even with no circle, so only
  // a plain member with none gets the front-door welcome.
  if (noGroups && !runsAnything) {
    return (
      <div className="flex flex-1 flex-col justify-center gap-6 px-5 py-8">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold text-foreground">
            Start your first circle
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-balance text-muted-foreground">
            Cetele is built around a circle, a small group that keeps a shared
            dhikr goal together. Create one and invite your people, or join one
            you&rsquo;ve been invited to.
          </p>
        </div>

        <Card className="mx-auto flex w-full max-w-sm flex-col gap-4 p-5">
          <div className="flex flex-col items-center gap-2">
            <NewGroupButton />
            <span className="text-xs text-muted-foreground">
              You&rsquo;ll be the owner. Invite others afterwards.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-foreground">
              Have an invite?
            </p>
            <JoinByCode />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 px-5 pt-6 pb-8 lg:px-8">
      <PageHeader
        title="Groups"
        subtitle={
          runsAnything
            ? "The branches you run and your circles"
            : "Circles you own or help run"
        }
        action={noGroups ? undefined : <NewGroupButton />}
      />

      {/* Desktop: the branches you run beside your circles, rather than one
          column stretched across the monitor. A phone keeps the single column,
          branches first. */}
      <div
        className={
          branches
            ? "flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10 xl:gap-x-14"
            : "flex flex-col gap-6"
        }
      >
        {branches && <div className="flex flex-col gap-6">{branches}</div>}
        <div className="flex flex-col gap-6">
          {noGroups ? (
            // An organiser is in no circle BY ROLE (D27): not a failure to start
            // one, so this is a quiet offer, not the new-member welcome.
            <section>
              <SectionHeading>Your circles</SectionHeading>
              <Card className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <NewGroupButton />
                  <span className="text-xs text-muted-foreground">
                    Start a circle of your own, or join one with an invite.
                  </span>
                </div>
                <JoinByCode />
              </Card>
            </section>
          ) : (
            <>
              <section>
                <SectionHeading>My groups ({owned.length})</SectionHeading>
                {owned.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                    You don&rsquo;t own any groups yet. Create one, or
                    you&rsquo;re a member of the circles below.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {owned.map((r) => (
                      <li key={r.groups!.id}>
                        <GroupCard row={r} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {shared.length > 0 && (
                <section>
                  <SectionHeading>
                    Shared with me ({shared.length})
                  </SectionHeading>
                  <ul className="flex flex-col gap-2">
                    {shared.map((r) => (
                      <li key={r.groups!.id}>
                        <GroupCard row={r} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {memberOf.length > 0 && (
                <section>
                  <SectionHeading>Member of ({memberOf.length})</SectionHeading>
                  <ul className="flex flex-col gap-2">
                    {memberOf.map((r) => (
                      <li key={r.groups!.id}>
                        <GroupCard row={r} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

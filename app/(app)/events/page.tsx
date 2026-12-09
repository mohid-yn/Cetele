import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants, Card, Screen } from "@/components/ui";
import { PageHeader } from "@/components/app/page-header";
import { EventCard } from "@/components/app/event-card";
import { SectionHeading } from "@/components/app/section-heading";
import { CalendarIcon, PlusIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/server";
import { q } from "@/lib/db-log";
import { toUpcoming } from "@/lib/events";
import {
  SharedDhikrList,
  toSharedDhikr,
} from "@/components/app/shared-dhikr-list";

/**
 * Events (D80): every camp and halaqah that reaches the member, from every
 * branch any of their circles is in. The member's own screen, like /roadmap
 * (D75): which circle is selected does not change it.
 *
 * One read (`my_upcoming_events`) carries the list, the member's answers and
 * the counts. The open group khatms and dhikr goals those same branches have
 * posted (D91) come from `branch_items_for_me`, the read Today's card uses.
 */
export default async function EventsPage() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims.sub as string | undefined;
  if (!me) redirect("/");

  const [
    { data: rows },
    { data: profile },
    { data: memberships },
    { data: running },
    { data: shared },
  ] = await Promise.all([
    q(
      "events.my_upcoming_events",
      supabase.rpc("my_upcoming_events", { p_limit: 50 }),
    ),
    q(
      "events.profile (timezone)",
      supabase.from("profiles").select("timezone").eq("id", me).maybeSingle(),
    ),
    q(
      "events.memberships (branch)",
      supabase
        .from("memberships")
        .select("role, groups(id, name, branch_id)")
        .eq("user_id", me),
    ),
    // Where this person can POST (D86): the branches they run, or all of
    // them for an organiser. Asked here because Events is where someone
    // thinks "we should put a camp on", so that is where the door is.
    q("events.places I run", supabase.rpc("my_steward_tree")),
    q("events.branch_items_for_me (0049)", supabase.rpc("branch_items_for_me")),
  ]);

  const events = (rows ?? []).map(toUpcoming);
  const tops = (running ?? []).filter((b) => b.depth === 0 && b.live);
  const postTo =
    tops.length === 1
      ? {
          href: `/admin/branches/${tops[0].id}`,
          label: `Post to ${tops[0].name}`,
        }
      : tops.length > 1
        ? { href: "/groups", label: "Post an event" }
        : null;
  const together = (shared ?? []).map(toSharedDhikr);
  const camps = events.filter((e) => e.kind === "camp");
  const halaqahs = events.filter((e) => e.kind !== "camp");
  const zone = profile?.timezone ?? "UTC";
  const nowISO = new Date().toISOString();
  const circles = (memberships ?? []).filter((m) => m.groups);
  const inBranch = circles.some((m) => m.groups?.branch_id);
  // Someone who can put their circle in a branch is told how; anyone else is
  // told who can.
  const leads = circles.find(
    (m) => !m.groups?.branch_id && (m.role === "owner" || m.role === "admin"),
  );

  return (
    <Screen>
      <PageHeader
        title="Events"
        subtitle="What your branches have on."
        action={
          postTo ? (
            <Link
              href={postTo.href}
              className={buttonVariants({ variant: "tonal", size: "sm" })}
            >
              <PlusIcon aria-hidden className="size-4" />
              {postTo.label}
            </Link>
          ) : undefined
        }
      />

      {events.length > 0 || together.length > 0 ? (
        // Camps first, as their own section (D83): they are rare, need an
        // answer weeks ahead, and were getting lost among weekly sessions.
        // Phone: camps, then khatms and goals (open now, joinable any day),
        // then halaqahs. From xl the dated events read down the left and the
        // khatms and goals sit beside them; the left wrapper is `contents`
        // below xl so `order` can interleave.
        <div
          className={
            together.length > 0
              ? "flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:items-start xl:gap-x-10"
              : "flex flex-col gap-6"
          }
        >
          <div className="contents xl:flex xl:flex-col xl:gap-6">
            {camps.length > 0 && (
              <section className="order-1 xl:order-none">
                <SectionHeading>Upcoming camps</SectionHeading>
                <ul className="flex flex-col gap-3">
                  {camps.map((e) => (
                    <li key={e.id}>
                      <EventCard event={e} viewerZone={zone} nowISO={nowISO} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {halaqahs.length > 0 && (
              <section className="order-3 xl:order-none">
                <SectionHeading>Halaqahs</SectionHeading>
                <ul className="flex flex-col gap-3">
                  {halaqahs.map((e) => (
                    <li key={e.id}>
                      <EventCard event={e} viewerZone={zone} nowISO={nowISO} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          {together.length > 0 && (
            <section className="order-2 xl:sticky xl:top-6 xl:order-none">
              <SectionHeading>Khatms and dhikr goals</SectionHeading>
              <SharedDhikrList items={together} />
            </section>
          )}
        </div>
      ) : (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-primary-100 text-primary-800">
            <CalendarIcon aria-hidden className="size-6" />
          </span>
          {inBranch ? (
            <p className="text-sm text-muted-foreground">
              Nothing coming up yet. New camps and halaqahs for your branch will
              appear here.
            </p>
          ) : circles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Events reach you through your circle. Join a circle first.
            </p>
          ) : leads ? (
            <p className="text-sm text-muted-foreground">
              Your circle is not in a branch yet, so no events reach it.{" "}
              <Link
                href={`/g/${leads.groups!.id}/group/manage?tab=settings`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Choose a branch for {leads.groups!.name}
              </Link>
              .
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Your circle is not in a branch yet, so no events reach it. Ask
              your circle&apos;s admin to choose one in Manage.
            </p>
          )}
        </Card>
      )}
    </Screen>
  );
}

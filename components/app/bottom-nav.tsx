"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { springGlide } from "@/lib/motion";
import {
  isGroupPicker,
  navItemsWithRoadmap,
  noGroupNavItems,
  resolveNavItem,
} from "./nav-items";
import { navItemVariants } from "./nav-item-variants";
import { AdminTabBar } from "./admin-tab-bar";
import { isAdminZone } from "@/lib/admin-zone";
import { useActiveGroupId } from "@/lib/use-active-group";
import { useHasGroups } from "@/lib/use-has-groups";
import { useHasRoadmap } from "@/lib/groups-store";
import { useIsSteward, useIsSuperAdmin } from "@/lib/viewer-store";

/** Mobile tab bar pinned to the bottom of the app column (hidden on desktop). */
export function BottomNav({
  initialHasGroups,
  initialGroupId,
  initialIsOrganiser,
  initialHasRoadmap,
}: {
  initialHasGroups: boolean;
  initialGroupId: string | null;
  initialIsOrganiser: boolean;
  initialHasRoadmap: boolean;
}) {
  const pathname = usePathname();
  const groupId = useActiveGroupId(initialGroupId);
  const hasGroups = useHasGroups(initialHasGroups);
  // No circle yet → collapse to the front door + you (the group tabs would be
  // dead links to /groups).
  const hasRoadmap = useHasRoadmap(initialHasRoadmap);
  // An organiser is in no circle by role (D27), so their Admin tab is the one
  // thing in this bar that no group page can publish — it comes from the
  // client-side viewer store instead.
  const isOrganiser = useIsSuperAdmin(initialIsOrganiser);
  // A branch admin in no circle has no switcher, so the bar carries Admin (D86).
  const runsBranch = useIsSteward();
  // …and the same collapse on the picker itself, where no circle is selected.
  if (isAdminZone(pathname, isOrganiser)) {
    return <AdminTabBar pathname={pathname} isOrganiser={isOrganiser} />;
  }

  const items =
    hasGroups && !isGroupPicker(pathname)
      ? navItemsWithRoadmap(hasRoadmap, isOrganiser)
      : noGroupNavItems(isOrganiser, hasRoadmap, hasGroups, runsBranch);

  return (
    <nav
      aria-label="Primary"
      // `bg-chrome`, not `bg-card`: the nav is the FRAME, not content. Sharing
      // --card made it pure white at 1.08:1 against the page, which is why it
      // read as a blank slab. Chrome recedes below the page in both themes.
      className="shrink-0 border-t border-border bg-chrome lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul
        className={cn(
          "mx-auto grid max-w-[28rem] gap-1 p-1.5",
          // Five tabs at 390px is ~72px each, which "Progress" fits at text-xs
          // with room to spare — measured, not assumed. The count is driven off
          // `items.length` rather than a second boolean so the grid can never
          // disagree with what is actually rendered.
          // Six (Khatms plus Roadmap or Admin, D89) is ~62px a tab, which
          // still clears the 44px target; labels are checked at 390px.
          items.length === 6
            ? "grid-cols-6"
            : items.length === 5
              ? "grid-cols-5"
              : items.length === 4
                ? "grid-cols-4"
                : items.length === 3
                  ? "grid-cols-3"
                  : "grid-cols-2",
        )}
      >
        {items.map((item) => {
          const { href, active } = resolveNavItem(item, pathname, groupId);
          const { shortLabel, Icon } = item;
          return (
            <li key={shortLabel}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={navItemVariants({ layout: "stack", active })}
              >
                {/* The pill sits behind the ICON, the way a native tab bar marks
                    its tab, and it is what slides between tabs. A filled block
                    around icon and label both ran into the bar's top edge and
                    changed visual weight with the label's width. */}
                <span className="relative isolate grid h-8 w-14 place-items-center">
                  {active && (
                    <motion.span
                      aria-hidden
                      layoutId="bottom-nav-active"
                      transition={springGlide}
                      className="absolute inset-0 -z-10 rounded-full bg-primary-container"
                    />
                  )}
                  <Icon className={cn("size-6", active && "stroke-[2.4]")} />
                </span>
                {shortLabel}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

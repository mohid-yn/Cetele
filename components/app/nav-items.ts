import {
  ArrowLeftIcon,
  CalendarIcon,
  FlagIcon,
  GridIcon,
  HomeIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from "./icons";
import { groupHref, groupSubPath, type GroupSubPath } from "@/lib/group-href";

/**
 * Primary navigation, shared by the mobile bottom bar and the desktop sidebar.
 * Four destinations, each with a single job: Today (personal), Group
 * (collective — folds in standings and the member's own progress), Events
 * (camps and halaqahs, D83), Profile (you). Shared khatms (D89) are not a tab:
 * they are occasional, so they surface on Today only when there is something
 * to do, with a quiet link to start one, and live under Profile.
 * `label` and `shortLabel` are kept identical so the tab name never changes
 * between mobile and desktop.
 *
 * Today and Group are group-scoped (CET-25): their real URL is
 * `/g/[groupId]/<sub>`, so they carry a `sub` path and resolve against the
 * active group at render time. Events and Profile are plain top-level routes:
 * the events list is the member's own, across every circle (D80).
 */
type NavIcon = typeof HomeIcon;
type ScopedItem = {
  sub: GroupSubPath;
  label: string;
  shortLabel: string;
  Icon: NavIcon;
};
type FlatItem = {
  href: string;
  label: string;
  shortLabel: string;
  Icon: NavIcon;
};

/** Events (D83): the member's own list across every circle, like Roadmap. */
const EVENTS_NAV_ITEM_DEF: FlatItem = {
  href: "/events",
  label: "Events",
  shortLabel: "Events",
  Icon: CalendarIcon,
};
export const EVENTS_NAV_ITEM = EVENTS_NAV_ITEM_DEF;

export const NAV_ITEMS: readonly (ScopedItem | FlatItem)[] = [
  { sub: "/today", label: "Today", shortLabel: "Today", Icon: HomeIcon },
  { sub: "/group", label: "Group", shortLabel: "Group", Icon: UsersIcon },
  // Events took Progress's place (D83). Progress is a section of Group now,
  // and `resolveNavItem` lights Group while it is open.
  {
    href: "/events",
    label: "Events",
    shortLabel: "Events",
    Icon: CalendarIcon,
  },
  { href: "/profile", label: "Profile", shortLabel: "Profile", Icon: UserIcon },
] as const;

/**
 * The Roadmap tab, inserted before Profile when ANY of the member's circles
 * follows a programme, whichever is selected (D75). Flat, because the screen is
 * the member's own: opening it leaves the selected circle alone. Kept out of
 * `NAV_ITEMS` because it is conditional, as most members follow no programme.
 */
export const ROADMAP_NAV_ITEM: FlatItem = {
  href: "/roadmap",
  label: "Roadmap",
  shortLabel: "Roadmap",
  Icon: FlagIcon,
};

/**
 * The organiser's door into the administration workspace.
 *
 * An organiser is deliberately in no circle (D27), so no group page can offer
 * this. Branches moved onto Groups (D90), so the workspace is Roadmaps and
 * Organisers, and the door lands on Roadmaps.
 */
export const ADMIN_NAV_ITEM: FlatItem = {
  href: "/programme",
  label: "Admin",
  shortLabel: "Admin",
  Icon: ShieldIcon,
};

/** The workspace's own tabs, which replace the member's nav inside it (D74). */
export const ADMIN_ZONE_ITEMS: readonly FlatItem[] = [
  // No Branches tab (D90): branches live on Groups, the way out below.
  {
    href: "/programme",
    label: "Roadmaps",
    shortLabel: "Roadmaps",
    Icon: FlagIcon,
  },
  {
    href: "/admin/organisers",
    label: "Organisers",
    shortLabel: "Organisers",
    Icon: UsersIcon,
  },
];

/**
 * The workspace's tabs for THIS viewer. Only organisers have any: a steward
 * (D79) runs branches, which live on Groups (D90), and never enters it.
 */
export function adminZoneItems(isOrganiser: boolean): readonly FlatItem[] {
  return isOrganiser ? ADMIN_ZONE_ITEMS : [];
}

/**
 * The way out, named for where it goes. The picker rather than the last circle,
 * because an organiser may be in none and the picker is right for both.
 */
export const ADMIN_ZONE_EXIT: FlatItem = {
  href: "/groups",
  label: "Groups",
  shortLabel: "Groups",
  Icon: ArrowLeftIcon,
};

/**
 * NAV_ITEMS with the conditional Roadmap tab spliced in before Profile.
 *
 * NO ADMIN TAB HERE ANY MORE (D86). It used to take this slot for an organiser
 * and give it up whenever a circle of theirs followed a roadmap, so the way in
 * came and went for reasons unrelated to administration, and a branch admin
 * never had one at all. The way in is now the circle switcher's "You run"
 * section, the same control for every place someone belongs to, plus the
 * Profile row. `isOrganiser` is kept for callers and ignored.
 */
export function navItemsWithRoadmap(
  hasRoadmap: boolean,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for callers, see above
  isOrganiser = false,
): readonly (ScopedItem | FlatItem)[] {
  if (!hasRoadmap) return NAV_ITEMS;
  return [...NAV_ITEMS.slice(0, -1), ROADMAP_NAV_ITEM, NAV_ITEMS.at(-1)!];
}

/**
 * Is the viewer standing on the circle PICKER — "no group selected"?
 *
 * The nav collapses here for the same reason it collapses for someone with no
 * circle at all: `/groups` is the screen whose entire job is to choose one, and
 * a bar of circle-scoped tabs on it is a claim that a choice has already been
 * made. Worse, the tabs are not even honest — they point at whatever circle was
 * last active, so the picker offers a way into a circle the member is in the
 * middle of navigating away from.
 *
 * Keyed on the ROUTE rather than on "is an active group resolved", because the
 * active-group cookie usually still holds the last circle while you are here —
 * so asking whether one is selected would answer "yes" on the very screen where
 * the member is saying otherwise.
 */
export function isGroupPicker(pathname: string): boolean {
  return pathname === "/groups" || pathname.startsWith("/groups/");
}

/**
 * The nav for someone with NO circle yet (a group-only app has nothing to show
 * on the group tabs). Collapses to the front door + you — Today/Group/Progress
 * would just be dead links to /groups otherwise.
 */
export const NO_GROUP_NAV_ITEMS: readonly FlatItem[] = [
  { href: "/groups", label: "Groups", shortLabel: "Groups", Icon: GridIcon },
  { href: "/profile", label: "Profile", shortLabel: "Profile", Icon: UserIcon },
] as const;

/**
 * The same front door for an organiser, who is in no circle BY ROLE rather than
 * by not having started one yet (D27) — so this is their permanent navigation,
 * not a temporary state they are expected to leave.
 */
export function noGroupNavItems(
  isOrganiser: boolean,
  hasRoadmap = false,
  hasGroups = false,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for callers (D90)
  runsBranch = false,
): readonly (ScopedItem | FlatItem)[] {
  // The roadmap and the events list are the member's own, across every circle,
  // so neither needs one SELECTED (D75, D76, D86). Events needs one to EXIST,
  // though: with no circle nothing can reach you, and the tab would be empty.
  // Admin is here for anyone with no switcher to reach it through: an organiser
  // in no circle (D27), or a branch admin who belongs to no circle (D86).
  return [
    NO_GROUP_NAV_ITEMS[0],
    ...(hasGroups ? [EVENTS_NAV_ITEM] : []),
    ...(hasRoadmap ? [ROADMAP_NAV_ITEM] : []),
    // A steward's branches are on Groups (D90), already the first tab here.
    ...(isOrganiser && !hasGroups ? [ADMIN_NAV_ITEM] : []),
    NO_GROUP_NAV_ITEMS.at(-1)!,
  ];
}

/**
 * Resolve a nav item to a concrete href + active state for the current path.
 * Group-scoped items point at the active group (or /groups when there is none);
 * a scoped item is active when the current group sub-path matches.
 */
export function resolveNavItem(
  item: ScopedItem | FlatItem,
  pathname: string,
  groupId: string | null,
): { href: string; active: boolean } {
  if ("href" in item) {
    // Branch pages and their camps live under Groups (D90).
    const underGroups =
      item.href === "/groups" &&
      (pathname.startsWith("/admin/branches") ||
        pathname.startsWith("/admin/events"));
    return {
      href: item.href,
      active:
        underGroups ||
        pathname === item.href ||
        pathname.startsWith(item.href + "/"),
    };
  }
  const href = groupId ? groupHref(groupId, item.sub) : "/groups";
  const sub = pathname.startsWith("/g/") ? groupSubPath(pathname) : null;
  // Progress is a section of Group (D83), so Group stays lit on it.
  const active =
    sub === item.sub || (item.sub === "/group" && sub === "/progress");
  return { href, active };
}

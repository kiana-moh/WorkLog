import type { FC } from "react";
import {
  Alert20Filled,
  Alert20Regular,
  ArrowSync20Filled,
  ArrowSync20Regular,
  CalendarWorkWeek20Filled,
  CalendarWorkWeek20Regular,
  type FluentIconsProps,
  Home20Filled,
  Home20Regular,
  Money20Filled,
  Money20Regular,
  People20Filled,
  People20Regular,
  Settings20Filled,
  Settings20Regular,
  TaskListSquareLtr20Filled,
  TaskListSquareLtr20Regular,
} from "@fluentui/react-icons";

export type NavSection = "main" | "admin";

export interface NavItem {
  label: string;
  href: string;
  /** 20px regular icon for the resting state. */
  icon: FC<FluentIconsProps>;
  /** Filled variant indicates the active route. */
  iconActive: FC<FluentIconsProps>;
  section: NavSection;
  adminOnly?: boolean;
}

/*
 * Navigation model. adminOnly items belong to the Administration section and
 * are filtered out entirely for employees (not rendered, not CSS-hidden). This
 * is the UI reflection of the role boundary — the API guards and the admin
 * route layouts remain the actual protection.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: "Today", href: "/today", icon: Home20Regular, iconActive: Home20Filled, section: "main" },
  {
    label: "My week",
    href: "/my-week",
    icon: CalendarWorkWeek20Regular,
    iconActive: CalendarWorkWeek20Filled,
    section: "main",
  },
  {
    label: "My pay",
    href: "/my-pay",
    icon: Money20Regular,
    iconActive: Money20Filled,
    section: "main",
  },
  {
    label: "My tasks",
    href: "/my-tasks",
    icon: TaskListSquareLtr20Regular,
    iconActive: TaskListSquareLtr20Filled,
    section: "main",
  },
  {
    // The admin dashboard landing (team overview + payroll summary + spend).
    label: "Team overview",
    href: "/admin",
    icon: People20Regular,
    iconActive: People20Filled,
    section: "admin",
    adminOnly: true,
  },
  {
    label: "Attention queue",
    href: "/admin/attention",
    icon: Alert20Regular,
    iconActive: Alert20Filled,
    section: "admin",
    adminOnly: true,
  },
  {
    label: "GitHub sync",
    href: "/github-sync",
    icon: ArrowSync20Regular,
    iconActive: ArrowSync20Filled,
    section: "admin",
    adminOnly: true,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings20Regular,
    iconActive: Settings20Filled,
    section: "admin",
    adminOnly: true,
  },
];

/** The nav label for the current path, for the top-bar title. The LONGEST
 *  matching href wins, so nested admin routes (e.g. /admin/attention) resolve
 *  to their own item rather than the /admin landing that also prefixes them. */
export function titleForPath(pathname: string): string {
  const matches = NAV_ITEMS.filter(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  ).sort((a, b) => b.href.length - a.href.length);
  return matches[0]?.label ?? "Worklog";
}

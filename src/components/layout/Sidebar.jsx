import React, { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { BrandLogo } from "@/components/common/BrandLogo";
import { isNavigationPathActive, sidebarGroupsForRole, ROLE_BASE } from "@/config/navigation";
import { ROLE_META } from "@/config/roleMeta";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";

function groupId(label) {
  return `navigation-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function NavItem({ item, base, collapsed, onNavigate }) {
  const Icon = item.icon;
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const to = `${base}/${item.slug}`;
  const active = isNavigationPathActive(location.pathname, to);
  const classes = `group flex min-h-9 items-center gap-2.5 rounded-md py-1 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] ${
    collapsed ? "justify-center px-0" : "px-3"
  } ${
    active
      ? "bg-white/15 font-semibold text-white shadow-[inset_2px_0_0_0_#C99A35]"
      : "font-medium text-white/70 hover:bg-white/10 hover:text-white"
  }`;
  const content = <>
    <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
    {!collapsed && <span className="truncate">{item.label}</span>}
  </>;
  const link = item.action === "logout" ? (
    <button
      type="button"
      onClick={async () => {
        await logout();
        onNavigate?.();
        navigate("/login", { replace: true });
      }}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={`${classes} w-full`}
    >
      {content}
    </button>
  ) : (
    <NavLink
      to={to}
      end={false}
      onClick={onNavigate}
      data-testid={`nav-${item.slug}`}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={classes}
    >
      {content}
    </NavLink>
  );
  if (!collapsed) return link;
  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" className="border-[#102F59] bg-[#102F59] text-white">
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}

export function SidebarContent({ role, collapsed, onNavigate, onToggleCollapsed, demo }) {
  const allGroups = sidebarGroupsForRole(role);
  const base = ROLE_BASE[role];
  const meta = ROLE_META[role];
  const location = useLocation();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const groups = query
    ? allGroups.map((group) => ({
      ...group,
      items: group.group.toLocaleLowerCase().includes(query)
        ? group.items
        : group.items.filter((item) => item.label.toLocaleLowerCase().includes(query)),
    })).filter((group) => group.items.length > 0)
    : allGroups;
  const activeGroup = allGroups.find((group) => group.items.some((item) =>
    isNavigationPathActive(location.pathname, `${base}/${item.slug}`)))?.group;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-white/10 bg-[#102F59] text-white shadow-[0_8px_24px_rgba(16,47,89,0.12)]">
      <div className={`flex shrink-0 border-b border-white/10 ${
        collapsed ? "h-[76px] flex-col items-center justify-center gap-0.5 px-1" : "h-[58px] items-center justify-between px-3"
      }`}>
        <BrandLogo
          variant="light"
          compact={collapsed}
          className={collapsed
            ? "[&>div:first-child]:h-7 [&>div:first-child]:w-7"
            : "min-w-0 flex-1 gap-2 [&>div:first-child]:h-8 [&>div:first-child]:w-8 [&>div:last-child]:min-w-0 [&>div:last-child>div:first-child]:text-[8px] [&>div:last-child>div:last-child]:truncate [&>div:last-child>div:last-child]:text-sm"}
        />
        {onToggleCollapsed && (
          <button type="button" onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`grid shrink-0 place-items-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#C99A35] ${
              collapsed ? "h-5 w-5" : "h-8 w-8"
            }`}>
            {collapsed
              ? <ChevronRight aria-hidden="true" className="h-4 w-4" />
              : <ChevronLeft aria-hidden="true" className="h-4 w-4" />}
          </button>
        )}
      </div>

      <TooltipProvider>
        {!collapsed && (
          <div className="shrink-0 px-3 pt-2.5">
            <label className="relative mt-2.5 block">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/50" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search navigation"
                aria-label="Search navigation"
                className="h-8 w-full rounded-lg border border-white/10 bg-white/[0.08] pl-8 pr-2 text-xs text-white placeholder:text-white/45 focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-[#C99A35]/70"
              />
            </label>
          </div>
        )}
        <nav aria-label="Primary navigation" className={`cdoe-scroll min-h-0 flex-1 space-y-3 overflow-y-auto ${collapsed ? "px-2 py-3" : "px-3 py-3"}`}>
          {groups.map((group) => {
            const isActiveGroup = activeGroup === group.group;
            const id = groupId(group.group);
            return (
              <section key={group.group} aria-label={group.group} data-testid={`navigation-group-${id}`}>
                {collapsed ? (
                  <div className="space-y-0.5 border-b border-white/10 pb-2 last:border-b-0">
                    <span className="sr-only">{group.group}</span>
                    {group.items.map((item) => (
                      <NavItem key={item.slug} item={item} base={base} collapsed onNavigate={onNavigate} />
                    ))}
                  </div>
                ) : (
                  <div>
                    <h2
                      id={id}
                      data-testid={`navigation-group-heading-${id}`}
                      className={`mb-1 flex min-h-8 items-center px-2 text-[10px] font-semibold uppercase tracking-[0.16em] ${
                        isActiveGroup ? "text-white/75" : "text-white/45"
                      }`}
                    >
                      <span className="truncate">{group.group}</span>
                    </h2>
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <NavItem key={item.slug} item={item} base={base} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
          {!groups.length && (
            <p className="px-2 py-5 text-center text-xs text-white/55">No navigation items found.</p>
          )}
        </nav>
      </TooltipProvider>

      <div className="shrink-0 border-t border-white/10 p-2">
        {!collapsed ? (
          <div className="flex min-h-9 items-center gap-2 rounded-lg bg-white/[0.06] px-2.5">
            {demo && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C99A35]" aria-hidden="true" />}
            <span className="text-[10px] font-medium text-white/55">Workspace</span>
            <span className="truncate text-[11px] font-semibold text-white">{meta?.short || meta?.label}</span>
          </div>
        ) : demo ? (
          <div className="mx-auto h-2 w-2 rounded-full bg-[#C99A35]" role="img" aria-label="Demo mode active" title="Demo mode active" />
        ) : null}
      </div>
    </div>
  );
}

export function DesktopSidebar({ role, collapsed, demo, onToggleCollapsed }) {
  return (
    <aside
      data-testid="desktop-sidebar"
      aria-label="Desktop navigation"
      className="sticky top-0 hidden h-screen shrink-0 p-2 pr-1 transition-[width] duration-200 ease-in-out lg:block"
      style={{ width: collapsed ? 72 : 264 }}
    >
      <SidebarContent role={role} collapsed={collapsed} onToggleCollapsed={onToggleCollapsed} demo={demo} />
    </aside>
  );
}

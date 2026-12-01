import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Menu, PanelLeftClose, PanelLeftOpen, Bell, BriefcaseBusiness, ChevronDown,
  User, Settings, BellRing, LifeBuoy, LogOut, Check, Lock,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { ROLE_META } from "@/config/roleMeta";
import { allRoutesForRole } from "@/config/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DemoModeBadge } from "@/components/common/DemoModeBanner";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function initials(name = "") {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "U";
}

export function Topbar({ onOpenMobile, onToggleSidebar, collapsed, pageTitle, demo }) {
  const navigate = useNavigate();
  const { user, activeRole, workspaces, switchWorkspace, logout } = useAuth();
  const meta = ROLE_META[activeRole] || {};
  const base = { super_admin: "/admin", student: "/student", faculty: "/faculty", representative: "/representative" }[activeRole];
  const roleRoutes = new Set(allRoutesForRole(activeRole).map((route) => route.slug));

  const doLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const onSwitch = async (ws) => {
    if (ws === activeRole) return;
    await switchWorkspace(ws);
    window.location.assign(`/${ws === "super_admin" ? "admin" : ws}/dashboard`);
  };

  return (
    <header
      data-testid="top-navbar"
      className="sticky top-0 z-30 flex h-16 min-w-0 items-center justify-between gap-2 border-b border-[#D6E1EE] bg-white px-3 sm:gap-3 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          data-testid="desktop-sidebar-toggle"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] lg:grid"
        >
          {collapsed ? <PanelLeftOpen aria-hidden="true" className="h-5 w-5" /> : <PanelLeftClose aria-hidden="true" className="h-5 w-5" />}
        </button>
        <button
          type="button"
          onClick={onOpenMobile}
          data-testid="mobile-drawer-toggle"
          aria-label="Open navigation"
          title="Open navigation"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] lg:hidden"
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <h1 data-testid="topbar-page-title" className="min-w-0 truncate font-serif-display text-base font-semibold leading-tight text-[#102F59] sm:text-lg">
            {pageTitle}
          </h1>
          {demo && <DemoModeBadge />}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {workspaces && workspaces.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                data-testid="workspace-switcher"
                aria-label={`Current workspace: ${meta.workspaceLabel}`}
                title="Switch workspace"
                className="flex h-10 max-w-40 items-center gap-2 rounded-lg border border-[#D6E1EE] bg-white px-2 text-xs font-medium text-[#102F59] transition-colors hover:bg-[#F4F8FC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] sm:max-w-52 sm:px-3"
              >
                <BriefcaseBusiness aria-hidden="true" className="h-4 w-4 shrink-0 text-[#4778AD]" />
                <span className="hidden truncate sm:inline">{meta.workspaceLabel}</span>
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Choose workspace</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {workspaces.map((ws) => (
                <DropdownMenuItem
                  key={ws}
                  data-testid={`workspace-option-${ws}`}
                  onClick={() => onSwitch(ws)}
                  className="flex items-center justify-between"
                  aria-current={ws === activeRole ? "page" : undefined}
                >
                  <span>{ROLE_META[ws]?.workspaceLabel || ws}</span>
                  {ws === activeRole && <Check className="h-4 w-4 text-[#2f7d5b]" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              data-testid="topbar-notifications-btn"
              aria-label="Notifications"
              title="Notifications"
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35]"
            >
              <Bell aria-hidden="true" className="h-5 w-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-1rem)]">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-2 py-3 text-sm text-[#4778AD]">Live notifications are not connected yet.</div>
            {roleRoutes.has("notifications") && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem data-testid="profile-notif-prefs" onSelect={() => navigate(`${base}/notifications`)}>
                  <BellRing aria-hidden="true" className="mr-2 h-4 w-4" /> Notification preferences
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              data-testid="topbar-profile-menu"
              aria-label={`Profile menu for ${user?.full_name || "user"}`}
              title="Open profile and account actions"
              className="flex min-w-10 items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 transition-colors hover:border-[#D6E1EE] hover:bg-[#F4F8FC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] sm:px-2"
            >
              <Avatar className="h-8 w-8 border border-[#D6E1EE]">
                <AvatarFallback className="bg-[#102F59] text-xs font-semibold text-white">
                  {initials(user?.full_name)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden max-w-36 text-left leading-tight md:block lg:max-w-48">
                <div className="truncate text-sm font-semibold text-[#102F59]" title={user?.full_name}>{user?.full_name}</div>
                <div className="text-[11px] text-[#4778AD]">{meta.label}</div>
              </div>
              <ChevronDown aria-hidden="true" className="hidden h-4 w-4 text-[#4778AD] sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="truncate">{user?.full_name}</div>
              <div className="truncate text-xs font-normal text-[#4778AD]">{user?.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {roleRoutes.has("my-profile") && (
              <DropdownMenuItem data-testid="profile-my-profile" onSelect={() => navigate(`${base}/my-profile`)}>
                <User aria-hidden="true" className="mr-2 h-4 w-4" /> My Profile
              </DropdownMenuItem>
            )}
            {roleRoutes.has("settings") && (
              <DropdownMenuItem data-testid="profile-settings" onSelect={() => navigate(`${base}/settings`)}>
                <Settings aria-hidden="true" className="mr-2 h-4 w-4" /> Settings
              </DropdownMenuItem>
            )}
            {roleRoutes.has("account-security") && (
              <DropdownMenuItem data-testid="profile-account-security" onSelect={() => navigate(`${base}/account-security`)}>
                <Lock aria-hidden="true" className="mr-2 h-4 w-4" /> Account Security
              </DropdownMenuItem>
            )}
            <DropdownMenuItem data-testid="profile-help" onSelect={() => navigate(`${base}/help-and-support`)}>
              <LifeBuoy aria-hidden="true" className="mr-2 h-4 w-4" /> Help & Support
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="profile-sign-out" onClick={doLogout} className="text-[#b23a52] focus:text-[#b23a52]">
              <LogOut className="mr-2 h-4 w-4" /> Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

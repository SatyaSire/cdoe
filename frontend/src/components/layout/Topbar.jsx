import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Menu, Search, Bell, ChevronDown, User, Settings, BellRing, LifeBuoy, LogOut, Check,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { ROLE_META } from "@/config/roleMeta";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const DEMO_NOTIFS = [
  { id: 1, title: "Welcome to CDOE Student Hub", body: "Explore your academic workspace.", unread: true },
  { id: 2, title: "Illustrative notification", body: "The notification engine arrives in a later phase.", unread: true },
];

function initials(name = "") {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "U";
}

export function Topbar({ onOpenMobile, crumbLabel }) {
  const navigate = useNavigate();
  const { user, activeRole, workspaces, switchWorkspace, logout, demo } = useAuth();
  const meta = ROLE_META[activeRole] || {};
  const unread = DEMO_NOTIFS.filter((n) => n.unread).length;
  const base = { super_admin: "/admin", student: "/student", faculty: "/faculty", representative: "/representative" }[activeRole];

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
      className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#D6E1EE] bg-white px-4 sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          data-testid="mobile-drawer-toggle"
          aria-label="Open navigation"
          className="grid h-9 w-9 place-items-center rounded-lg text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <div className="hidden items-center gap-1.5 text-xs text-[#4778AD] sm:flex">
            <span className="hidden sm:inline">CDOE Portal</span>
            <span className="hidden sm:inline">/</span>
            <span className="truncate">{meta.crumb}</span>
            <span>/</span>
            <span className="truncate font-medium text-[#102F59]">{crumbLabel}</span>
          </div>
          <div className="truncate font-serif-display text-base font-semibold leading-tight text-[#102F59]">
            {crumbLabel}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* search placeholder */}
        <button
          type="button"
          data-testid="topbar-search"
          className="hidden items-center gap-2 rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] px-3 py-2 text-sm text-[#4778AD] transition-colors hover:border-[#4778AD]/40 md:flex"
        >
          <Search className="h-4 w-4" />
          <span>Search syllabus, resources…</span>
        </button>

        {/* workspace switcher (only when >1 authorized workspace) */}
        {workspaces && workspaces.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                data-testid="workspace-switcher"
                className="hidden items-center gap-1.5 rounded-xl border border-[#D6E1EE] bg-white px-3 py-2 text-xs font-medium text-[#102F59] transition-colors hover:bg-[#DCE7F4] sm:flex"
              >
                {meta.workspaceLabel}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {workspaces.map((ws) => (
                <DropdownMenuItem
                  key={ws}
                  data-testid={`workspace-option-${ws}`}
                  onClick={() => onSwitch(ws)}
                  className="flex items-center justify-between"
                >
                  {ROLE_META[ws]?.workspaceLabel || ws}
                  {ws === activeRole && <Check className="h-4 w-4 text-[#2f7d5b]" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* notifications */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              data-testid="topbar-notifications-btn"
              aria-label="Notifications"
              className="relative grid h-9 w-9 place-items-center rounded-lg text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35]"
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span
                  data-testid="notifications-unread-badge"
                  className="absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#b23a52] px-1 text-[10px] font-bold text-white ring-2 ring-white"
                >
                  {unread}
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              Notifications <Badge variant="secondary" className="bg-[#DCE7F4] text-[#102F59]">{unread} new</Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {DEMO_NOTIFS.map((n) => (
              <div key={n.id} className="px-2 py-2">
                <div className="flex items-start gap-2">
                  <BellRing className="mt-0.5 h-4 w-4 text-[#4778AD]" />
                  <div>
                    <div className="text-sm font-medium text-[#102F59]">{n.title}</div>
                    <div className="text-xs text-[#4778AD]">{n.body}</div>
                  </div>
                </div>
              </div>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-center text-[11px] text-[#4778AD]">Illustrative demonstration data</div>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* profile */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              data-testid="topbar-profile-menu"
              className="flex items-center gap-2 rounded-xl border border-transparent px-1.5 py-1 transition-colors hover:border-[#D6E1EE] hover:bg-[#F4F8FC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35]"
            >
              <Avatar className="h-8 w-8 border border-[#D6E1EE]">
                <AvatarFallback className="bg-[#102F59] text-xs font-semibold text-white">
                  {initials(user?.full_name)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden text-left leading-tight sm:block">
                <div className="max-w-[140px] truncate text-sm font-semibold text-[#102F59]">{user?.full_name}</div>
                <div className="text-[11px] text-[#4778AD]">{meta.label}</div>
              </div>
              <ChevronDown className="hidden h-4 w-4 text-[#4778AD] sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="truncate">{user?.full_name}</div>
              <div className="truncate text-xs font-normal text-[#4778AD]">{user?.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="profile-my-profile" onClick={() => navigate(`${base}/my-profile`)}>
              <User className="mr-2 h-4 w-4" /> My Profile
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="profile-settings" onClick={() => navigate(`${base}/settings`)}>
              <Settings className="mr-2 h-4 w-4" /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="profile-notif-prefs" onClick={() => navigate(`${base}/notifications`)}>
              <BellRing className="mr-2 h-4 w-4" /> Notification Preferences
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="profile-help" onClick={() => navigate(`${base}/help-and-support`)}>
              <LifeBuoy className="mr-2 h-4 w-4" /> Help & Support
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

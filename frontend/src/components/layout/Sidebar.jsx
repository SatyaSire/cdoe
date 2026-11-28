import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import { BrandLogo } from "@/components/common/BrandLogo";
import { NAV, ROLE_BASE } from "@/config/navigation";
import { ROLE_META } from "@/config/roleMeta";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";

function NavItem({ it, base, collapsed, onNavigate, onLogout }) {
  const Icon = it.icon;
  const location = useLocation();

  if (it.action === "logout") {
    const btn = (
      <button
        type="button"
        onClick={onLogout}
        data-testid="nav-sign-out"
        className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] ${collapsed ? "justify-center" : ""}`}
      >
        <LogOut className="h-[18px] w-[18px] shrink-0" />
        {!collapsed && <span>Sign Out</span>}
      </button>
    );
    return collapsed ? wrapTip(btn, "Sign Out") : btn;
  }

  const to = `${base}/${it.slug}`;
  const active = location.pathname === to;
  const link = (
    <NavLink
      to={to}
      onClick={onNavigate}
      data-testid={`nav-${it.slug}`}
      aria-current={active ? "page" : undefined}
      className={() =>
        `group flex items-center gap-3 rounded-xl py-2.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] ${
          collapsed ? "justify-center px-0" : "px-3"
        } ${
          active
            ? "bg-white/15 font-semibold text-white shadow-[inset_3px_0_0_0_#C99A35]"
            : "font-medium text-white/70 hover:bg-white/10 hover:text-white active:bg-white/15"
        }`
      }
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span className="truncate">{it.label}</span>}
    </NavLink>
  );
  return collapsed ? wrapTip(link, it.label) : link;
}

function wrapTip(node, label) {
  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild>{node}</TooltipTrigger>
      <TooltipContent side="right" className="border-[#102F59] bg-[#102F59] text-white">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export function SidebarContent({ role, collapsed, onNavigate, onLogout, demo }) {
  const groups = NAV[role] || [];
  const base = ROLE_BASE[role];
  const meta = ROLE_META[role];

  return (
    <div className="flex h-full flex-col bg-[#102F59] text-white">
      {/* brand */}
      <div className={`flex h-16 items-center border-b border-white/10 ${collapsed ? "justify-center px-2" : "px-4"}`}>
        <BrandLogo variant="light" compact={collapsed} />
      </div>

      {/* nav */}
      <TooltipProvider>
        <nav className="cdoe-scroll flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {groups.map((grp) => (
            <div key={grp.group}>
              {!collapsed ? (
                <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                  {grp.group}
                </div>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-white/10" />
              )}
              <div className="space-y-0.5">
                {grp.items.map((it) => (
                  <NavItem
                    key={it.label}
                    it={it}
                    base={base}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                    onLogout={onLogout}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>
      </TooltipProvider>

      {/* footer */}
      <div className="border-t border-white/10 p-3">
        {!collapsed ? (
          <div className="rounded-xl bg-white/5 px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-[0.14em] text-white/45">Active workspace</div>
            <div className="text-sm font-semibold text-white">{meta?.workspaceLabel}</div>
            {demo && (
              <div className="mt-1.5 inline-flex rounded-full bg-[#C99A35] px-2 py-0.5 text-[10px] font-semibold text-white">
                DEMO MODE ACTIVE
              </div>
            )}
          </div>
        ) : (
          demo && <div className="mx-auto h-2 w-2 rounded-full bg-[#C99A35] cdoe-pulse" title="Demo mode active" />
        )}
      </div>
    </div>
  );
}

export function DesktopSidebar({ role, collapsed, setCollapsed, onLogout, demo }) {
  return (
    <aside
      data-testid="desktop-sidebar"
      className="relative hidden shrink-0 transition-[width] duration-300 ease-in-out lg:block"
      style={{ width: collapsed ? 76 : 264 }}
    >
      <div className="fixed inset-y-0 left-0" style={{ width: collapsed ? 76 : 264 }}>
        <SidebarContent role={role} collapsed={collapsed} onLogout={onLogout} demo={demo} />
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          data-testid="drawer-collapse-toggle"
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          className="absolute -right-3 top-20 grid h-6 w-6 place-items-center rounded-full border border-[#D6E1EE] bg-white text-[#102F59] shadow-md transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35]"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
}

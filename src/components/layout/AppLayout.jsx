import React, { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { DesktopSidebar, SidebarContent } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { pageLabelForPath } from "@/config/navigation";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const COLLAPSE_KEY = "cdoe_drawer_collapsed";

export default function AppLayout() {
  const { activeRole, demo } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = (event) => {
      if (event.matches) setMobileOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  const pageTitle = pageLabelForPath(activeRole, location.pathname);

  return (
    <div
      className="grid min-h-screen grid-cols-1 bg-[#F4F8FC] lg:grid-cols-[var(--sidebar-width)_minmax(0,1fr)]"
      style={{ "--sidebar-width": collapsed ? "72px" : "264px" }}
      data-testid="app-layout"
    >
      <DesktopSidebar
        role={activeRole}
        collapsed={collapsed}
        demo={demo}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
      />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" closeLabel="Close navigation" className="w-[min(280px,85vw)] border-0 p-0 [&>button]:text-white" data-testid="mobile-drawer">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent role={activeRole} collapsed={false} onNavigate={() => setMobileOpen(false)} demo={demo} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-col">
        <Topbar
          pageTitle={pageTitle}
          collapsed={collapsed}
          demo={demo}
          onToggleSidebar={() => setCollapsed((value) => !value)}
          onOpenMobile={() => setMobileOpen(true)}
        />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 2xl:px-10 lg:py-6" data-testid="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { DesktopSidebar, SidebarContent } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { DemoModeBanner } from "@/components/common/DemoModeBanner";
import { routesForRole } from "@/config/navigation";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const COLLAPSE_KEY = "cdoe_drawer_collapsed";

export default function AppLayout() {
  const { activeRole, demo, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const current = routesForRole(activeRole).find((r) => r.path === location.pathname);
  const crumbLabel = current?.label || (location.pathname.endsWith("/status") ? "Registration Status" : "Workspace");

  const onLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-[#F4F8FC]" data-testid="app-layout">
      <DesktopSidebar role={activeRole} collapsed={collapsed} setCollapsed={setCollapsed} onLogout={onLogout} demo={demo} />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[280px] border-0 p-0 [&>button]:text-white" data-testid="mobile-drawer">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent role={activeRole} collapsed={false} onNavigate={() => setMobileOpen(false)} onLogout={onLogout} demo={demo} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        {demo && <DemoModeBanner />}
        <Topbar onOpenMobile={() => setMobileOpen(true)} crumbLabel={crumbLabel} />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8" data-testid="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

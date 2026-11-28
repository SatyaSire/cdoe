import React from "react";
import { BrandLogo } from "@/components/common/BrandLogo";
import { INSTITUTION } from "@/config/roleMeta";

export function AuthShell({ children, wide = false }) {
  return (
    <div className="cdoe-auth-canvas relative min-h-screen w-full overflow-hidden">
      {/* flowing decorative arcs */}
      <div className="cdoe-arc" style={{ width: 620, height: 620, top: -260, right: -180 }} />
      <div className="cdoe-arc" style={{ width: 420, height: 420, bottom: -200, left: -140 }} />
      <div className="cdoe-arc" style={{ width: 860, height: 860, top: -380, left: "35%" }} />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <BrandLogo />
        <div className="hidden text-right sm:block">
          <div className="text-xs font-medium uppercase tracking-[0.16em] text-[#4778AD]">
            {INSTITUTION.department}
          </div>
          <div className="text-sm font-semibold text-[#102F59]">{INSTITUTION.programme} · Distance Portal</div>
        </div>
      </header>

      <main className="relative z-10 flex min-h-[calc(100vh-88px)] items-center justify-center px-4 pb-12 pt-2 sm:px-6">
        <div className={`w-full ${wide ? "max-w-4xl" : "max-w-md"} min-w-0 cdoe-fade-up`}>{children}</div>
      </main>
    </div>
  );
}

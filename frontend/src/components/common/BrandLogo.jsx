import React from "react";
import { GraduationCap } from "lucide-react";
import { INSTITUTION } from "@/config/roleMeta";

export function BrandLogo({ variant = "dark", compact = false, className = "" }) {
  const onDark = variant === "light";
  return (
    <div className={`flex items-center gap-3 ${className}`} data-testid="brand-logo">
      <div
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
          onDark ? "bg-white/10 ring-1 ring-white/20" : "bg-[#102F59]"
        }`}
      >
        <GraduationCap className={onDark ? "h-5 w-5 text-[#C99A35]" : "h-5 w-5 text-[#C99A35]"} />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-[10px] font-medium uppercase tracking-[0.18em] ${onDark ? "text-[#C99A35]" : "text-[#4778AD]"}`}>
            {INSTITUTION.university}
          </div>
          <div className={`font-serif-display text-lg font-semibold ${onDark ? "text-white" : "text-[#102F59]"}`}>
            {INSTITUTION.app}
          </div>
        </div>
      )}
    </div>
  );
}

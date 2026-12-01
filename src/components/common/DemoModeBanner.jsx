import React from "react";
import { FlaskConical } from "lucide-react";

export function DemoModeBadge({ className = "" }) {
  return (
    <span
      data-testid="demo-mode-indicator"
      aria-label="Demo mode. Sample data is illustrative."
      title="This workspace is running in demo mode with illustrative data."
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-[#C99A35]/35 bg-[#C99A35]/10 px-2.5 text-[11px] font-semibold text-[#8A651A] ${className}`}
    >
      <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
      <span>Demo mode</span>
      <span className="hidden font-normal sm:inline">· sample data</span>
    </span>
  );
}

import React from "react";
import { FlaskConical } from "lucide-react";

export function DemoModeBanner({ className = "" }) {
  return (
    <div
      data-testid="demo-mode-indicator"
      className={`flex items-center justify-center gap-2 bg-[#C99A35] px-4 py-1.5 text-center text-xs font-medium text-white ${className}`}
    >
      <FlaskConical className="h-3.5 w-3.5" />
      <span className="sm:hidden">Demo Mode · illustrative data</span>
      <span className="hidden sm:inline">Demo Mode — you are exploring CDOE Student Hub with a sample account. Data is illustrative.</span>
    </div>
  );
}

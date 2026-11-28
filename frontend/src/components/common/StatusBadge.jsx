import React from "react";

const TONES = {
  muted: "bg-[#DCE7F4] text-[#4778AD]",
  info: "bg-[#DCE7F4] text-[#102F59] border border-[#4778AD]/40",
  gold: "bg-[#C99A35]/15 text-[#8a6718] border border-[#C99A35]/50",
  success: "bg-[#e3f2ea] text-[#2f7d5b] border border-[#2f7d5b]/30",
  danger: "bg-[#fbe6ea] text-[#b23a52] border border-[#b23a52]/30",
};

export function StatusBadge({ tone = "muted", children, testId, className = "" }) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium tracking-wide ${TONES[tone] || TONES.muted} ${className}`}
    >
      {children}
    </span>
  );
}

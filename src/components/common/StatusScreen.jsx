import React from "react";
import { useNavigate } from "react-router-dom";
import { AuthShell } from "@/components/common/AuthShell";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";

/**
 * Generic premium academic status screen used by every auth status route
 * (registration submitted, pending, additional info, rejected, suspended,
 * access denied, session expired).
 */
export function StatusScreen({
  icon: Icon,
  iconTone = "gold",
  badge,
  badgeTone = "gold",
  title,
  message,
  reference,
  children,
  primary,
  secondary,
  testId = "status-screen",
}) {
  const navigate = useNavigate();
  const toneBg = {
    gold: "bg-[#C99A35]/12 text-[#C99A35]",
    navy: "bg-[#102F59]/8 text-[#102F59]",
    success: "bg-[#e3f2ea] text-[#2f7d5b]",
    danger: "bg-[#fbe6ea] text-[#b23a52]",
    steel: "bg-[#DCE7F4] text-[#4778AD]",
  }[iconTone];

  return (
    <AuthShell>
      <div
        data-testid={testId}
        className="rounded-3xl border border-[#D6E1EE] bg-white p-8 text-center shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-10"
      >
        {Icon && (
          <div className={`mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl ${toneBg}`}>
            <Icon className="h-8 w-8" />
          </div>
        )}
        {badge && (
          <div className="mb-3 flex justify-center">
            <StatusBadge tone={badgeTone}>{badge}</StatusBadge>
          </div>
        )}
        <h1 className="font-serif-display text-2xl font-semibold text-[#102F59] sm:text-3xl">{title}</h1>
        {message && <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#172B45]/80">{message}</p>}
        {reference && (
          <div className="mx-auto mt-5 inline-flex flex-col rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] px-6 py-3">
            <span className="text-[10px] uppercase tracking-[0.18em] text-[#4778AD]">Application Reference</span>
            <span className="font-mono text-base font-semibold text-[#102F59]" data-testid="status-reference">{reference}</span>
          </div>
        )}
        {children && <div className="mt-6 text-left">{children}</div>}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {secondary && (
            <Button
              variant="outline"
              data-testid="status-secondary-btn"
              onClick={() => (secondary.onClick ? secondary.onClick() : navigate(secondary.to || "/login"))}
              className="rounded-xl border-[#D6E1EE] text-[#102F59] hover:bg-[#DCE7F4]"
            >
              {secondary.label}
            </Button>
          )}
          {primary && (
            <Button
              data-testid="status-primary-btn"
              onClick={() => (primary.onClick ? primary.onClick() : navigate(primary.to || "/login"))}
              className="rounded-xl bg-[#102F59] text-white hover:bg-[#0d2544]"
            >
              {primary.label}
            </Button>
          )}
        </div>
      </div>
    </AuthShell>
  );
}

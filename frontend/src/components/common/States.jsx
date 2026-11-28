import React from "react";
import { Loader2 } from "lucide-react";

export function Spinner({ label = "Loading", full = false }) {
  const content = (
    <div className="flex flex-col items-center gap-3 text-[#4778AD]">
      <Loader2 className="h-6 w-6 animate-spin text-[#102F59]" />
      <span className="text-sm">{label}…</span>
    </div>
  );
  if (full)
    return <div className="grid min-h-screen place-items-center bg-[#F4F8FC]" data-testid="loading-screen">{content}</div>;
  return <div className="grid place-items-center py-16" data-testid="loading-block">{content}</div>;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6E1EE] bg-white px-6 py-14 text-center" data-testid="empty-state">
      {Icon && (
        <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-[#DCE7F4]">
          <Icon className="h-7 w-7 text-[#4778AD]" />
        </div>
      )}
      <h3 className="text-lg font-semibold text-[#102F59]">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm text-[#4778AD]">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

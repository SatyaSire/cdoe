import React from "react";
import { Loader2 } from "lucide-react";

export function Spinner({ label = "Loading", full = false }) {
  const content = (
    <div className="flex flex-col items-center gap-2.5 text-[#4778AD]">
      <Loader2 className="h-6 w-6 animate-spin text-[#102F59]" />
      <span className="text-sm">{label}…</span>
    </div>
  );
  if (full)
    return <div className="grid min-h-screen place-items-center bg-[#F4F8FC]" data-testid="loading-screen">{content}</div>;
  return <div className="grid place-items-center py-12" data-testid="loading-block">{content}</div>;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6E1EE] bg-white px-5 py-10 text-center" data-testid="empty-state">
      {Icon && (
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[#DCE7F4]">
          <Icon aria-hidden="true" className="h-5 w-5 text-[#4778AD]" />
        </div>
      )}
      <h3 className="text-base font-semibold text-[#102F59]">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm text-[#4778AD]">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

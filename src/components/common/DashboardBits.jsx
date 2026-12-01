import React from "react";
import { Link } from "react-router-dom";

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">{eyebrow}</p>}
        <h1 className="mt-1 font-serif-display text-2xl font-semibold text-[#102F59] sm:text-3xl" data-testid="page-title">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-3xl text-sm leading-5 text-[#4778AD]">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, hint, testId, accent = false }) {
  return (
    <div data-testid={testId} className={`rounded-xl border p-4 ${accent ? "border-[#102F59] bg-[#102F59] text-white" : "border-[#D6E1EE] bg-white"}`}>
      <div className="flex items-start justify-between">
        <span className={`text-xs font-medium ${accent ? "text-white/70" : "text-[#4778AD]"}`}>{label}</span>
        {Icon && <Icon aria-hidden="true" className={`h-5 w-5 ${accent ? "text-[#C99A35]" : "text-[#4778AD]"}`} />}
      </div>
      <div className={`mt-3 text-2xl font-semibold tabular-nums ${accent ? "text-white" : "text-[#102F59]"}`} data-testid={testId ? `${testId}-value` : undefined}>{value}</div>
      {hint && <div className={`mt-1 text-xs ${accent ? "text-white/60" : "text-[#4778AD]"}`}>{hint}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className = "", testId }) {
  return (
    <section data-testid={testId} className={`rounded-xl border border-[#D6E1EE] bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-[#D6E1EE] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#102F59]">{title}</h2>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function QuickLinks({ links }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {links.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} data-testid={`quick-link-${to.split("/").pop()}`}
          className="flex items-center gap-3 rounded-lg border border-[#D6E1EE] px-3 py-2.5 text-sm font-medium text-[#102F59] transition-colors hover:border-[#4778AD] hover:bg-[#F4F8FC]">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#DCE7F4] text-[#4778AD]"><Icon className="h-4 w-4" /></span>
          {label}
        </Link>
      ))}
    </div>
  );
}

export function IllustrativeNote({ children = "Figures explicitly marked illustrative are demonstration data; other values are returned by the connected workspace APIs." }) {
  return <p className="mt-6 text-center text-xs text-[#64788f]" data-testid="illustrative-note">{children}</p>;
}

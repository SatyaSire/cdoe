import React from "react";
import { Link } from "react-router-dom";
import { Construction, Compass } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { homePathForRole } from "@/config/roleMeta";
import { PageHeader } from "@/components/common/DashboardBits";
import { EmptyState } from "@/components/common/States";
import { Button } from "@/components/ui/button";

export function ModulePlaceholder({ label, description }) {
  const { activeRole } = useAuth();
  return (
    <div data-testid="module-placeholder">
      <PageHeader eyebrow="Module" title={label} />
      <section className="max-w-3xl rounded-xl border border-[#D6E1EE] bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#DCE7F4] text-[#4778AD]">
            <Construction aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#102F59]">{label} is coming soon</h2>
            <p className="mt-1 text-sm leading-5 text-[#64788f]">{description}</p>
            <p className="mt-2 text-xs text-[#64788f]">This destination is not an active workflow yet.</p>
          </div>
        </div>
        <div className="mt-5">
          <Button asChild size="sm" className="bg-[#102F59] text-white hover:bg-[#0d2544]">
            <Link to={homePathForRole(activeRole)} data-testid="placeholder-back-dashboard">Back to dashboard</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#F4F8FC] p-6" data-testid="not-found-page">
      <EmptyState icon={Compass} title="Page not found" description="The page you're looking for doesn't exist or has moved."
        action={<Button asChild className="rounded-xl bg-[#102F59]"><Link to="/" data-testid="not-found-home">Go home</Link></Button>} />
    </div>
  );
}

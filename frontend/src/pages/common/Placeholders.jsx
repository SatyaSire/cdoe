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
      <EmptyState icon={Construction} title={`${label} is coming soon`} description={description}
        action={<Button asChild className="rounded-xl bg-[#102F59]"><Link to={homePathForRole(activeRole)} data-testid="placeholder-back-dashboard">Back to dashboard</Link></Button>} />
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

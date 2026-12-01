import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, ShieldCheck, GraduationCap, Presentation, Users, Hourglass, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { errText } from "@/lib/api";
import { destinationAfterLogin } from "@/pages/auth/Login";

const DEMOS = [
  { id: "super_admin", name: "Platform Administrator", role: "Super Admin", icon: ShieldCheck, desc: "Full platform administration and registration approvals." },
  { id: "approved_student", name: "Aarav Rao", role: "Approved Student", icon: GraduationCap, desc: "Complete student academic workspace." },
  { id: "faculty", name: "Prof. Neha Shah", role: "Faculty", icon: Presentation, desc: "Teaching workspace for assigned subjects." },
  { id: "representative", name: "Rohan Mehta", role: "Student Representative", icon: Users, desc: "Batch coordination functions." },
  { id: "pending_student", name: "Priya Sharma", role: "Pending Student", icon: Hourglass, desc: "Registration awaiting approval — status only." },
];

export function DemoAccountsPanel({ redirect }) {
  const { demoLogin } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);

  const enter = async (id) => {
    if (busy) return;
    setBusy(id);
    try {
      const data = await demoLogin(id);
      toast.success(`Demo: signed in as ${data.user.full_name}`);
      navigate(destinationAfterLogin(data, redirect), { replace: true });
    } catch (err) {
      toast.error(errText(err, "Demo access unavailable."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section data-testid="demo-accounts-panel" className="min-w-0 rounded-3xl border border-[#D6E1EE] bg-[#102F59] p-6 text-white shadow-[0_20px_50px_-10px_rgba(16,47,89,0.3)] sm:p-9">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">
        <FlaskConical className="h-4 w-4" /> Demo Accounts
      </div>
      <h2 className="mt-2 font-serif-display text-2xl font-semibold">Explore a sample workspace</h2>
      <p className="mt-1.5 text-sm text-white/65">
        Development fixtures with illustrative data. Each opens an existing seeded account — it does not grant any role.
      </p>
      <div className="mt-5 space-y-2.5">
        {DEMOS.map((d) => {
          const Icon = d.icon;
          return (
            <button key={d.id} type="button" onClick={() => enter(d.id)} disabled={!!busy}
              data-testid={`demo-login-${d.id}`}
              className="group flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left transition-colors hover:border-[#C99A35]/60 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A35] disabled:opacity-60">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[#C99A35]">
                {busy === d.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{d.name}</span>
                  <span className="rounded-full bg-[#C99A35]/20 px-2 py-0.5 text-[10px] font-semibold text-[#e8c77d]">{d.role}</span>
                </div>
                <div className="text-xs text-white/60">{d.desc}</div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

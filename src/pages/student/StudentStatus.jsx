import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Hourglass, AlertTriangle, XCircle, ShieldAlert, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Spinner } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Panel } from "@/components/common/DashboardBits";
import { STATUS_META } from "@/config/roleMeta";
import { Button } from "@/components/ui/button";

const COPY = {
  pending_verification: { icon: Hourglass, title: "Your registration is pending approval", body: "The CDOE administration is verifying your details. Academic modules unlock once your registration is approved." },
  submitted: { icon: Hourglass, title: "Your registration has been submitted", body: "It will be reviewed shortly." },
  additional_info_required: { icon: AlertTriangle, title: "Additional information required", body: "The administration needs more information before approving your registration." },
  rejected: { icon: XCircle, title: "Registration not approved", body: "Your registration was not approved. Contact the CDOE administration office for guidance." },
  suspended: { icon: ShieldAlert, title: "Account suspended", body: "Your access is on administrative hold. Contact the CDOE administration." },
  approved: { icon: CheckCircle2, title: "Your registration is approved", body: "You have full access to your academic workspace." },
};

export default function StudentStatus() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.get("/student/registration-status").then(({ data: d }) => setData(d)).catch((e) => toast.error(errText(e)));
  useEffect(() => {
    load();
  }, []);

  const resubmit = async () => {
    setBusy(true);
    try {
      await api.post("/student/resubmit");
      toast.success("Registration resubmitted for verification.");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Spinner label="Loading registration status" />;
  const c = COPY[data.status] || COPY.pending_verification;
  const Icon = c.icon;
  const meta = STATUS_META[data.status] || {};
  const en = data.academic?.enrollment;

  return (
    <div className="mx-auto max-w-3xl" data-testid="student-status-page">
      <div className="rounded-3xl border border-[#D6E1EE] bg-white p-8 text-center">
        <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-[#C99A35]/12 text-[#C99A35]"><Icon className="h-8 w-8" /></div>
        <StatusBadge tone={meta.tone} testId="registration-status-badge">{meta.label}</StatusBadge>
        <h1 className="mt-3 font-serif-display text-2xl font-semibold text-[#102F59] sm:text-3xl" data-testid="registration-status-title">{c.title}</h1>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#172B45]/80">{c.body}</p>
        {data.admin_message && (
          <div className="mx-auto mt-5 max-w-lg rounded-xl border border-[#C99A35]/40 bg-[#C99A35]/10 px-4 py-3 text-left text-sm text-[#172B45]" data-testid="registration-admin-message">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#C99A35]">Message from administration</div>
            {data.admin_message}
          </div>
        )}
        <div className="mx-auto mt-5 inline-flex flex-col rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] px-6 py-3">
          <span className="text-[10px] uppercase tracking-[0.18em] text-[#4778AD]">Application Reference</span>
          <span className="font-mono font-semibold text-[#102F59]" data-testid="registration-reference">{data.reference_number}</span>
        </div>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {data.status === "additional_info_required" && (
            <Button onClick={resubmit} disabled={busy} data-testid="registration-resubmit-btn" className="rounded-xl bg-[#C99A35] hover:bg-[#b5882b]">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} I have provided the information — resubmit
            </Button>
          )}
          {data.status === "approved" && (
            <Button onClick={async () => { await refresh(); navigate("/student/dashboard"); }} data-testid="registration-go-dashboard-btn" className="rounded-xl bg-[#102F59]">Go to dashboard</Button>
          )}
        </div>
      </div>
      {en && (
        <Panel title="Submitted academic details" className="mt-6" testId="registration-academic-panel">
          <div className="mb-3 text-sm text-[#4778AD]">Batch {data.academic.batch} · Semester {data.academic.semester} · {en.subject_count} subjects · {en.total_credits} credits</div>
          <ul className="space-y-1.5 text-sm">
            {en.enrolled_subjects.map((s) => <li key={s.code} className="flex justify-between"><span className="text-[#102F59]">{s.code} — {s.name}</span><span className="text-[#4778AD]">{s.credits} cr</span></li>)}
          </ul>
        </Panel>
      )}
    </div>
  );
}

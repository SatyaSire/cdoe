import React, { useEffect, useState } from "react";
import { Loader2, Inbox } from "lucide-react";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { Spinner, EmptyState } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/common/DashboardBits";
import { STATUS_META } from "@/config/roleMeta";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

const FILTERS = [
  { v: "", l: "All" }, { v: "pending_verification", l: "Pending" }, { v: "additional_info_required", l: "Info requested" },
  { v: "approved", l: "Approved" }, { v: "rejected", l: "Rejected" }, { v: "suspended", l: "Suspended" },
];
const ACTIONS = {
  approve: { label: "Approve", cls: "bg-[#2f7d5b] hover:bg-[#276a4d] text-white", needsMsg: false },
  request_info: { label: "Request info", cls: "bg-[#C99A35] hover:bg-[#b5882b] text-white", needsMsg: true },
  reject: { label: "Reject", cls: "bg-[#b23a52] hover:bg-[#9a3146] text-white", needsMsg: true },
  suspend: { label: "Suspend", cls: "bg-[#172B45] hover:bg-black text-white", needsMsg: true },
  reinstate: { label: "Reinstate", cls: "bg-[#102F59] hover:bg-[#0d2544] text-white", needsMsg: false },
};
const AVAILABLE = {
  pending_verification: ["approve", "request_info", "reject"],
  submitted: ["approve", "request_info", "reject"],
  additional_info_required: ["approve", "reject"],
  approved: ["suspend"],
  rejected: ["approve"],
  suspended: ["reinstate"],
};

export default function AdminRegistrations({ defaultFilter = "" }) {
  const [filter, setFilter] = useState(defaultFilter);
  const [rows, setRows] = useState(null);
  const [dlg, setDlg] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    setRows(null);
    api.get("/admin/registrations", { params: { status_filter: filter || undefined } })
      .then(({ data }) => setRows(data.registrations)).catch((e) => { toast.error(errText(e)); setRows([]); });
  };
  useEffect(load, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (ACTIONS[dlg.action].needsMsg && !msg.trim()) return toast.error("Please add a message for the student.");
    setBusy(true);
    try {
      await api.post(`/admin/registrations/${dlg.row.id}/action`, { action: dlg.action, message: msg.trim() || null });
      toast.success(`${ACTIONS[dlg.action].label}: ${dlg.row.full_name}`);
      setDlg(null);
      setMsg("");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="admin-registrations-page">
      <PageHeader eyebrow="User Management" title="Student registrations" subtitle="Review, approve or act on student self-registrations." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.v || "all"} type="button" onClick={() => setFilter(f.v)} data-testid={`reg-filter-${f.v || "all"}`}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${filter === f.v ? "border-[#102F59] bg-[#102F59] text-white" : "border-[#D6E1EE] bg-white text-[#102F59] hover:bg-[#DCE7F4]"}`}>
            {f.l}
          </button>
        ))}
      </div>
      {!rows ? <Spinner label="Loading registrations" /> : rows.length === 0 ? (
        <EmptyState icon={Inbox} title="No registrations" description="No student registrations match this filter." />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const m = STATUS_META[r.status] || {};
            const en = r.academic?.enrollment;
            return (
              <div key={r.id} data-testid={`reg-row-${r.email}`} className="flex flex-col gap-4 rounded-2xl border border-[#D6E1EE] bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#102F59]">{r.full_name}</span>
                    <StatusBadge tone={m.tone} testId={`reg-status-${r.email}`}>{m.label}</StatusBadge>
                    {r.is_demo && <span className="rounded-full bg-[#C99A35]/15 px-2 py-0.5 text-[10px] font-semibold text-[#C99A35]">DEMO</span>}
                  </div>
                  <div className="mt-1 truncate text-sm text-[#4778AD]">{r.email}{r.mobile ? ` · ${r.country_code} ${r.mobile}` : ""}</div>
                  <div className="mt-1 text-xs text-[#172B45]/70">
                    {r.reference_number} · Batch {r.academic?.batch || "—"} · Sem {r.academic?.semester || "—"}{en ? ` · ${en.subject_count} subjects / ${en.total_credits} cr` : ""}
                  </div>
                  {r.admin_message && <div className="mt-1 text-xs italic text-[#C99A35]">Note: {r.admin_message}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(AVAILABLE[r.status] || []).map((a) => (
                    <Button key={a} size="sm" onClick={() => { setDlg({ row: r, action: a }); setMsg(""); }} data-testid={`reg-action-${a}-${r.email}`} className={`rounded-lg ${ACTIONS[a].cls}`}>
                      {ACTIONS[a].label}
                    </Button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent data-testid="reg-action-dialog">
          {dlg && (
            <>
              <DialogHeader>
                <DialogTitle>{ACTIONS[dlg.action].label} registration</DialogTitle>
                <DialogDescription>{dlg.row.full_name} · {dlg.row.email}</DialogDescription>
              </DialogHeader>
              <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="reg-action-message"
                placeholder={ACTIONS[dlg.action].needsMsg ? "Message shown to the student (required)" : "Optional note"} />
              <DialogFooter>
                <Button variant="outline" onClick={() => setDlg(null)} data-testid="reg-action-cancel">Cancel</Button>
                <Button onClick={run} disabled={busy} data-testid="reg-action-confirm" className={ACTIONS[dlg.action].cls}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirm
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

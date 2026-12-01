import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen, CheckCircle2, Clock3, Eye, FilterX, Plus, Search, Users,
} from "lucide-react";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader } from "@/components/common/DashboardBits";
import { EmptyState, Spinner } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const EMPTY_FILTERS = {
  programme_id: "", academic_year_id: "", batch_id: "", semester_id: "",
};
const selectClass = "h-10 w-full rounded-xl border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const dateLabel = (value, empty = "—") => value ? new Intl.DateTimeFormat("en-IN", {
  day: "2-digit", month: "short", year: "numeric",
}).format(new Date(`${value}T00:00:00`)) : empty;

function AssignmentDialog({ open, onOpenChange, meta, assignment, initialAllocation, busy, onSave }) {
  const [form, setForm] = useState({
    faculty_id: "", allocation_id: "", start_date: new Date().toISOString().slice(0, 10), end_date: "",
  });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm(assignment ? {
      faculty_id: assignment.faculty_id,
      allocation_id: assignment.allocation?.id || "",
      start_date: assignment.start_date || new Date().toISOString().slice(0, 10),
      end_date: assignment.end_date || "",
    } : {
      faculty_id: meta?.faculty?.find((row) => row.active)?.id || "",
      allocation_id: initialAllocation || "",
      start_date: new Date().toISOString().slice(0, 10),
      end_date: "",
    });
  }, [open, assignment, initialAllocation, meta]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () => {
    setError("");
    if (!form.faculty_id) return setError("Select an active faculty member.");
    if (!form.allocation_id) return setError("Select an active subject allocation.");
    if (form.end_date && form.end_date < form.start_date) return setError("End date must be on or after the start date.");
    onSave({
      faculty_id: form.faculty_id,
      allocation_id: form.allocation_id,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-[#102F59]">{assignment ? "Edit or reassign faculty" : "Create faculty assignment"}</DialogTitle>
          <DialogDescription>Assignments use existing faculty and subject-offering records. No workload hours or lecture completion are inferred.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="assignment-faculty">Active faculty member</Label>
            <select id="assignment-faculty" className={selectClass} value={form.faculty_id} onChange={(event) => set("faculty_id", event.target.value)}>
              <option value="">Select faculty</option>
              {(meta?.faculty || []).filter((row) => row.active).map((row) => (
                <option key={row.id} value={row.id}>{row.name}{row.faculty_id ? ` · ${row.faculty_id}` : ""}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assignment-offering">Active subject allocation</Label>
            <select id="assignment-offering" className={selectClass} value={form.allocation_id} onChange={(event) => set("allocation_id", event.target.value)}>
              <option value="">Select offering</option>
              {(meta?.allocations || []).map((row) => (
                <option key={row.id} value={row.id}>{row.subject_code} — {row.subject_name} · {row.batch_code} · Sem {row.semester_number}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assignment-start">Start date</Label>
            <Input id="assignment-start" type="date" className={selectClass} value={form.start_date} onChange={(event) => set("start_date", event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assignment-end">End date (optional)</Label>
            <Input id="assignment-end" type="date" className={selectClass} value={form.end_date} onChange={(event) => set("end_date", event.target.value)} />
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-[#b23a52]">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy} onClick={submit} className="bg-[#102F59] hover:bg-[#0d2544]">
            {assignment ? "Save assignment" : "Create assignment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ assignment, onClose }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!assignment) return undefined;
    let active = true;
    setHistory(null);
    setError("");
    api.get(`/admin/faculty-assignments/${assignment.id}/history`)
      .then(({ data }) => { if (active) setHistory(data.history || []); })
      .catch((requestError) => { if (active) setError(errText(requestError, "Unable to load assignment history.")); });
    return () => { active = false; };
  }, [assignment]);

  return (
    <Dialog open={!!assignment} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-[#102F59]">Assignment history</DialogTitle><DialogDescription>{assignment?.subject_code} · {assignment?.faculty_name}</DialogDescription></DialogHeader>
        {error ? <p role="alert" className="text-sm text-[#b23a52]">{error}</p> : !history ? <Spinner label="Loading assignment history" /> : history.length === 0 ? (
          <p className="text-sm text-[#4778AD]">No recorded changes are available for this legacy assignment.</p>
        ) : (
          <ol className="max-h-80 space-y-3 overflow-y-auto">
            {history.slice().reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] p-3">
                <div className="font-medium capitalize text-[#102F59]">{entry.action}</div>
                <div className="mt-1 text-xs text-[#4778AD]">{entry.at ? new Date(entry.at).toLocaleString() : "Time unavailable"} · Actor {entry.actor_id || "unknown"}</div>
                {entry.before && <pre className="mt-2 overflow-auto text-xs text-[#172B45]">Before: {JSON.stringify(entry.before)}</pre>}
                {entry.after && <pre className="mt-1 overflow-auto text-xs text-[#172B45]">After: {JSON.stringify(entry.after)}</pre>}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssignmentDetailsDialog({ assignment, onClose, onHistory }) {
  const details = [
    ["Faculty", assignment?.faculty_name],
    ["Faculty account", assignment?.faculty_status],
    ["Subject allocation", assignment?.allocation?.id || "Legacy reference"],
    ["Subject", assignment?.subject_name && `${assignment.subject_name} (${assignment.subject_code || "no code"})`],
    ["Programme", assignment?.programme_name],
    ["Academic year", assignment?.academic_year_name],
    ["Batch", assignment?.batch_name],
    ["Semester", assignment?.semester_number && `Semester ${assignment.semester_number}`],
    ["Status", assignment?.status],
    ["Start date", dateLabel(assignment?.start_date, "Unknown")],
    ["End date", dateLabel(assignment?.end_date, "No end date")],
    ["Coverage eligible", assignment?.eligible ? "Yes" : "No"],
  ];

  return (
    <Dialog open={!!assignment} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-[#102F59]">Assignment details</DialogTitle><DialogDescription>Current responsibility and linked academic offering.</DialogDescription></DialogHeader>
        <dl className="grid gap-3 sm:grid-cols-2">
          {details.map(([label, value]) => <div key={label} className="rounded-xl bg-[#F4F8FC] p-3"><dt className="text-[11px] font-semibold uppercase tracking-wide text-[#4778AD]">{label}</dt><dd className="mt-1 break-words text-sm text-[#172B45]">{value || "—"}</dd></div>)}
        </dl>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={onHistory} className="bg-[#102F59] hover:bg-[#0d2544]">View history</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Metric({ icon: Icon, label, value, note }) {
  return (
    <div className="rounded-2xl border border-[#D6E1EE] bg-white p-4">
      <div className="flex items-center justify-between gap-3 text-sm text-[#4778AD]"><span>{label}</span><Icon className="h-4 w-4" /></div>
      <div className="mt-2 text-2xl font-semibold text-[#102F59]">{value ?? "—"}</div>
      {note && <p className="mt-1 text-xs text-[#4778AD]">{note}</p>}
    </div>
  );
}

export default function FacultyAssignmentManagement() {
  const [meta, setMeta] = useState(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [view, setView] = useState("coverage");
  const [assignments, setAssignments] = useState(null);
  const [coverage, setCoverage] = useState(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [dataError, setDataError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState(null);
  const [initialAllocation, setInitialAllocation] = useState("");
  const [historyAssignment, setHistoryAssignment] = useState(null);
  const [detailsAssignment, setDetailsAssignment] = useState(null);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      const { data } = await api.get("/admin/faculty-assignments/meta");
      setMeta(data);
      setMetaError("");
    } catch (requestError) {
      setMeta(null);
      setMetaError(errText(requestError, "Unable to load assignment options."));
    } finally {
      setMetaLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    setAssignments(null);
    setCoverage(null);
    setDataLoading(true);
    setDataError("");
    const params = {
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    };
    try {
      const [listResponse, coverageResponse] = await Promise.all([
        api.get("/admin/faculty-assignments", {
          params: { ...params, search: appliedSearch || undefined, status_filter: statusFilter || undefined, page, page_size: 20 },
        }),
        api.get("/admin/faculty-assignments/coverage", { params }),
      ]);
      setAssignments(listResponse.data);
      setCoverage(coverageResponse.data);
    } catch (requestError) {
      setDataError(errText(requestError, "Unable to load faculty assignments and coverage."));
    } finally {
      setDataLoading(false);
    }
  }, [filters, appliedSearch, statusFilter, page]);

  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => { loadData(); }, [loadData]);

  const choices = useMemo(() => {
    const available = meta?.allocations || [];
    const batches = (meta?.batches || []).filter((row) =>
      (!filters.programme_id || row.programme_id === filters.programme_id) &&
      (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id));
    return {
      programmes: meta?.programmes || [],
      years: (meta?.academic_years || []).filter((row) => !filters.programme_id || row.programme_id === filters.programme_id),
      batches,
      semesters: (meta?.semesters || []).filter((row) =>
        (!filters.programme_id || row.programme_id === filters.programme_id) &&
        (!filters.academic_year_id || batches.some((batch) => batch.id === row.batch_id)) &&
        (!filters.batch_id || row.batch_id === filters.batch_id)),
      allocations: available.filter((row) =>
        (!filters.programme_id || row.programme_id === filters.programme_id) &&
        (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id) &&
        (!filters.batch_id || row.batch_id === filters.batch_id) &&
        (!filters.semester_id || row.semester_id === filters.semester_id)),
    };
  }, [meta, filters]);

  const setFilter = (key, value) => {
    setPage(1);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      if (key === "programme_id") {
        next.academic_year_id = "";
        next.batch_id = "";
        next.semester_id = "";
      } else if (key === "academic_year_id") {
        next.batch_id = "";
        next.semester_id = "";
      } else if (key === "batch_id") next.semester_id = "";
      return next;
    });
  };

  const save = async (payload) => {
    setBusy(true);
    try {
      if (editing) await api.put(`/admin/faculty-assignments/${editing.id}`, payload);
      else await api.post("/admin/faculty-assignments", payload);
      toast.success(editing ? "Faculty assignment updated." : "Faculty assignment created.");
      setDialog(false);
      setEditing(null);
      setInitialAllocation("");
      await loadData();
    } catch (requestError) {
      const errors = requestError?.response?.data?.detail?.errors;
      toast.error(errors ? Object.values(errors).join(" ") : errText(requestError, "Unable to save the assignment."));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (assignment, status) => {
    try {
      await api.patch(`/admin/faculty-assignments/${assignment.id}/status`, { status });
      toast.success(`Assignment ${status}.`);
      await loadData();
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to update assignment status."));
    }
  };

  const openNew = (allocationId = "") => {
    setEditing(null);
    setInitialAllocation(allocationId);
    setDialog(true);
  };

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setSearch("");
    setAppliedSearch("");
    setStatusFilter("");
    setPage(1);
  };

  const rows = assignments?.assignments || [];
  const metrics = coverage?.summary;
  const loadError = metaError || dataError;

  return (
    <div>
      <PageHeader eyebrow="Academic Management" title="Faculty Assignments & Teaching Coverage"
        subtitle="Manage faculty responsibilities for existing academic subject offerings and identify coverage gaps."
        actions={<Button disabled={!meta || metaLoading} onClick={() => openNew()} className="h-10 rounded-xl bg-[#102F59] hover:bg-[#0d2544]"><Plus /> New assignment</Button>} />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric icon={Users} label="Faculty members" value={metrics?.total_faculty} note={`${metrics?.active_faculty ?? "—"} active and eligible`} />
        <Metric icon={CheckCircle2} label="Active assignments" value={metrics?.active_assignments} note="Current date and active account considered" />
        <Metric icon={BookOpen} label="Allocated subjects with faculty" value={metrics?.assigned_subject_allocations} />
        <Metric icon={Clock3} label="Coverage gaps" value={metrics?.unassigned_subject_allocations} note={metrics ? `${metrics.coverage_percentage}% of active offerings covered` : ""} />
        <Metric icon={Users} label="Faculty with multiple assignments" value={metrics?.faculty_with_multiple_assignments} />
      </div>

      {metrics?.faculty_workload?.length > 0 && (
        <section className="mb-5 rounded-2xl border border-[#D6E1EE] bg-white p-4">
          <h2 className="font-semibold text-[#102F59]">Faculty assignment counts</h2>
          <p className="mb-3 mt-1 text-xs text-[#4778AD]">Counts are active assignments only; teaching hours are not defined by the current data model.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {metrics.faculty_workload.map((row) => (
              <div key={row.faculty_id} className="rounded-xl bg-[#F4F8FC] p-3">
                <div className="flex items-center justify-between gap-3"><span className="font-medium text-[#102F59]">{row.faculty_name}</span><StatusBadge tone="info">{row.active_assignment_count} active</StatusBadge></div>
                <ul className="mt-2 space-y-1 text-xs text-[#4778AD]">{row.subjects.map((subject) => <li key={subject}>{subject}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mb-5 rounded-2xl border border-[#D6E1EE] bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          <div><Label htmlFor="coverage-programme">Programme</Label><select id="coverage-programme" value={filters.programme_id} onChange={(event) => setFilter("programme_id", event.target.value)} className={`${selectClass} mt-1.5`}><option value="">All programmes</option>{choices.programmes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></div>
          <div><Label htmlFor="coverage-year">Academic year</Label><select id="coverage-year" value={filters.academic_year_id} onChange={(event) => setFilter("academic_year_id", event.target.value)} className={`${selectClass} mt-1.5`}><option value="">All years</option>{choices.years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></div>
          <div><Label htmlFor="coverage-batch">Batch</Label><select id="coverage-batch" value={filters.batch_id} onChange={(event) => setFilter("batch_id", event.target.value)} className={`${selectClass} mt-1.5`}><option value="">All batches</option>{choices.batches.map((row) => <option key={row.id} value={row.id}>{row.name || row.code}</option>)}</select></div>
          <div><Label htmlFor="coverage-semester">Semester</Label><select id="coverage-semester" value={filters.semester_id} onChange={(event) => setFilter("semester_id", event.target.value)} className={`${selectClass} mt-1.5`}><option value="">All semesters</option>{choices.semesters.map((row) => <option key={row.id} value={row.id}>Semester {row.number}</option>)}</select></div>
          <div className="flex items-end"><Button variant="outline" onClick={clearFilters} className="h-10 w-full border-[#D6E1EE]"><FilterX className="mr-2 h-4 w-4" /> Clear</Button></div>
        </div>
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button variant={view === "coverage" ? "default" : "outline"} onClick={() => setView("coverage")} className={view === "coverage" ? "bg-[#102F59]" : "border-[#D6E1EE]"}>Teaching coverage</Button>
          <Button variant={view === "assignments" ? "default" : "outline"} onClick={() => setView("assignments")} className={view === "assignments" ? "bg-[#102F59]" : "border-[#D6E1EE]"}>Assignments</Button>
        </div>
        {view === "assignments" && <form onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedSearch(search); }} className="flex flex-wrap gap-2">
          <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-[#4778AD]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search faculty or subject" className="h-10 w-64 rounded-xl border-[#D6E1EE] pl-9" /></div>
          <select aria-label="Assignment status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value); }} className={selectClass}><option value="">All statuses</option><option value="active">Active</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="inactive">Legacy inactive</option></select>
          <Button type="submit" className="bg-[#4778AD] hover:bg-[#3d6998]">Search</Button>
        </form>}
      </div>

      {loadError && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#f1c4cd] bg-[#fbe6ea] p-3 text-sm text-[#b23a52]"><span>{loadError}</span><Button variant="outline" size="sm" onClick={() => { loadMeta(); loadData(); }}>Retry</Button></div>}
      {metaLoading || dataLoading ? <Spinner label="Loading faculty assignment data" /> : !meta || !assignments || !coverage ? (
        <EmptyState title="Assignment data is unavailable" description={loadError || "Required assignment data could not be loaded."} action={<Button variant="outline" onClick={() => { loadMeta(); loadData(); }}>Retry</Button>} />
      ) : view === "coverage" ? (
        coverage.allocations.length === 0 ? (
          <EmptyState icon={BookOpen} title="No active subject allocations" description="Create an active subject allocation in Subject & Credit Management to start managing teaching coverage." />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white">
            <Table>
              <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">Subject allocation</TableHead><TableHead>Programme</TableHead><TableHead>Batch / semester</TableHead><TableHead>Teaching coverage</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
              <TableBody>{coverage.allocations.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="px-4"><div className="font-semibold text-[#102F59]">{row.subject_name}</div><div className="font-mono text-xs text-[#4778AD]">{row.subject_code}</div></TableCell>
                  <TableCell>{row.programme_name}</TableCell>
                  <TableCell>{row.batch_code} · Semester {row.semester_number}</TableCell>
                  <TableCell>{row.covered ? <div className="space-y-1">{row.faculty.map((person) => <div key={person.id} className="text-sm text-[#172B45]">{person.name}</div>)}<StatusBadge tone="success">Assigned</StatusBadge></div> : <StatusBadge tone="danger">Unassigned</StatusBadge>}</TableCell>
                  <TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => openNew(row.id)} className="border-[#D6E1EE]">{row.covered ? "Assign another" : "Assign faculty"}</Button></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        )
      ) : rows.length === 0 ? (
        <EmptyState icon={Users} title="No assignments found" description="No faculty assignments match the selected academic offering and search." action={<Button onClick={() => openNew()} className="bg-[#102F59]"><Plus className="mr-2 h-4 w-4" /> Create assignment</Button>} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white">
          <Table>
            <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">Faculty</TableHead><TableHead>Subject</TableHead><TableHead>Batch / semester</TableHead><TableHead>Assignment dates</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((row) => (
              <TableRow key={`${row.faculty_id}-${row.id}`}>
                <TableCell className="px-4"><div className="font-medium text-[#102F59]">{row.faculty_name}</div>{row.legacy && <div className="text-xs text-[#4778AD]">Legacy assignment</div>}</TableCell>
                <TableCell><div>{row.subject_name || "Unknown subject"}</div><div className="font-mono text-xs text-[#4778AD]">{row.subject_code || "—"}</div></TableCell>
                <TableCell>{row.batch_name || "—"} · {row.semester_number ? `Semester ${row.semester_number}` : "Semester unavailable"}</TableCell>
                <TableCell>{dateLabel(row.start_date, "Unknown")} – {dateLabel(row.end_date, "No end date")}</TableCell>
                <TableCell><StatusBadge tone={row.status === "active" && row.eligible ? "success" : row.status === "completed" ? "info" : "muted"}>{row.eligible ? row.status : `${row.status} · not eligible`}</StatusBadge></TableCell>
                <TableCell><div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" aria-label="View assignment details" onClick={() => setDetailsAssignment(row)}><Eye className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="View assignment history" onClick={() => setHistoryAssignment(row)}><Clock3 className="h-4 w-4" /></Button>
                  {row.status === "active" && <><Button variant="ghost" size="sm" onClick={() => { setEditing(row); setInitialAllocation(row.allocation?.id || ""); setDialog(true); }}>Edit / reassign</Button><Button variant="ghost" size="sm" onClick={() => changeStatus(row, "completed")}>Complete</Button><Button variant="ghost" size="sm" className="text-[#b23a52]" onClick={() => changeStatus(row, "cancelled")}>Cancel</Button></>}
                </div></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </div>
      )}

      {view === "assignments" && assignments && assignments.pagination?.pages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <p className="text-sm text-[#4778AD]">Page {assignments.pagination.page} of {assignments.pagination.pages} · {assignments.pagination.total} assignments</p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            <Button variant="outline" disabled={page >= assignments.pagination.pages} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </div>
      )}

      <AssignmentDialog open={dialog} onOpenChange={(open) => { setDialog(open); if (!open) { setEditing(null); setInitialAllocation(""); } }}
        meta={meta} assignment={editing} initialAllocation={initialAllocation} busy={busy} onSave={save} />
      <HistoryDialog assignment={historyAssignment} onClose={() => setHistoryAssignment(null)} />
      <AssignmentDetailsDialog assignment={detailsAssignment} onClose={() => setDetailsAssignment(null)}
        onHistory={() => { setHistoryAssignment(detailsAssignment); setDetailsAssignment(null); }} />
    </div>
  );
}

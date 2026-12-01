import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive, BookCopy, CalendarClock, CalendarRange, CheckCircle2, ChevronLeft,
  ChevronRight, Edit3, Eye, FilterX, Layers, Loader2, Plus, Search,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader, StatCard } from "@/components/common/DashboardBits";
import { EmptyState, Spinner } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const sections = {
  programmes: {
    title: "Programmes", singular: "Programme", icon: BookCopy, responseKey: "programmes",
    description: "Manage programme identity, duration, credits and availability.",
    statuses: ["active", "inactive", "archived"],
  },
  "academic-years": {
    title: "Academic years", singular: "Academic year", icon: CalendarRange, responseKey: "academic_years",
    description: "Manage programme academic periods and the current academic year.",
    statuses: ["upcoming", "active", "completed", "archived"],
  },
  batches: {
    title: "Batches", singular: "Batch", icon: Layers, responseKey: "batches",
    description: "Manage admission cohorts, programme relationships and expected completion.",
    statuses: ["upcoming", "active", "completed", "archived"],
  },
  semesters: {
    title: "Semesters", singular: "Semester", icon: CalendarClock, responseKey: "semesters",
    description: "Manage the semester structure for each programme and batch.",
    statuses: ["upcoming", "active", "completed", "archived"],
  },
};

const summaryCards = [
  ["total_programmes", "Total programmes", BookCopy],
  ["active_academic_years", "Active academic years", CalendarRange],
  ["total_batches", "Total batches", Layers],
  ["active_semesters", "Active semesters", CalendarClock],
];

const tone = { active: "success", inactive: "muted", upcoming: "info", completed: "gold", archived: "muted" };
const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const inputClass = "h-10 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]";
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`)) : "—";
const titleCase = (value) => value ? value.replaceAll("_", " ").replace(/\b\w/g, (v) => v.toUpperCase()) : "—";

function initialForm(kind, meta) {
  const programme = meta?.programmes?.[0];
  const year = meta?.academic_years?.find((v) => v.programme_id === programme?.id) || meta?.academic_years?.[0];
  const batch = meta?.batch_records?.find((v) => v.programme_id === programme?.id) || meta?.batch_records?.[0];
  if (kind === "programmes") return {
    name: "", code: "", short_name: "", institution: "University of Mumbai",
    department: "Centre for Distance and Online Education (CDOE)", description: "",
    duration: "2 years", total_semesters: 4, total_credits: "", status: "active",
  };
  if (kind === "academic-years") return {
    name: "", start_date: "", end_date: "", programme_id: programme?.id || "",
    status: "upcoming", is_current: false,
  };
  if (kind === "batches") return {
    name: "", code: "", programme_id: programme?.id || "", academic_year_id: year?.id || "",
    admission_year: "", start_date: "", expected_completion_date: "", status: "upcoming", description: "",
  };
  return {
    number: 1, name: "Semester 1", programme_id: programme?.id || "", batch_id: batch?.id || "",
    start_date: "", end_date: "", status: "upcoming", is_current: false,
  };
}

function Field({ label, error, children, wide = false }) {
  return (
    <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <Label className="text-[#172B45]">{label}</Label>
      {children}
      {error && <p className="text-xs text-[#b23a52]">{error}</p>}
    </div>
  );
}

function AcademicForm({ kind, initial, meta, errors, busy, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || initialForm(kind, meta));
  useEffect(() => setForm(initial || initialForm(kind, meta)), [initial, kind, meta]);
  const set = (key, value) => setForm((valueState) => ({ ...valueState, [key]: value }));
  const programmes = meta?.programmes || [];
  const years = (meta?.academic_years || []).filter((v) => v.programme_id === form.programme_id);
  const batches = (meta?.batch_records || []).filter((v) => v.programme_id === form.programme_id);

  const programmeFields = (
    <>
      <Field label="Programme name" error={errors.name} wide><Input value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} required /></Field>
      <Field label="Programme code" error={errors.code}><Input value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className={inputClass} required /></Field>
      <Field label="Short name" error={errors.short_name}><Input value={form.short_name} onChange={(e) => set("short_name", e.target.value)} className={inputClass} required /></Field>
      <Field label="Institution / University" error={errors.institution}><Input value={form.institution} onChange={(e) => set("institution", e.target.value)} className={inputClass} required /></Field>
      <Field label="Department / Centre" error={errors.department}><Input value={form.department} onChange={(e) => set("department", e.target.value)} className={inputClass} required /></Field>
      <Field label="Programme duration" error={errors.duration}><Input value={form.duration} onChange={(e) => set("duration", e.target.value)} className={inputClass} required /></Field>
      <Field label="Total semesters" error={errors.total_semesters}><Input type="number" min="1" value={form.total_semesters} onChange={(e) => set("total_semesters", Number(e.target.value))} className={inputClass} required /></Field>
      <Field label="Total credits" error={errors.total_credits}><Input type="number" min="0" value={form.total_credits ?? ""} onChange={(e) => set("total_credits", e.target.value === "" ? null : Number(e.target.value))} placeholder="Not configured" className={inputClass} /></Field>
      <Field label="Programme status" error={errors.status}>
        <select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}>{sections.programmes.statuses.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select>
      </Field>
      <Field label="Programme description" error={errors.description} wide><Textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} className="min-h-24 border-[#D6E1EE]" /></Field>
    </>
  );

  const relationField = (
    <Field label="Programme" error={errors.programme_id}>
      <select value={form.programme_id} onChange={(e) => set("programme_id", e.target.value)} className={selectClass}>
        {programmes.map((v) => <option key={v.id} value={v.id}>{v.short_name || v.name}</option>)}
      </select>
    </Field>
  );

  let fields = programmeFields;
  if (kind === "academic-years") fields = (
    <>
      <Field label="Academic year name" error={errors.name}><Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. 2027-29" className={inputClass} required /></Field>
      {relationField}
      <Field label="Start date" error={errors.start_date}><Input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="End date" error={errors.end_date}><Input type="date" value={form.end_date} onChange={(e) => set("end_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="Status" error={errors.status}><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}>{sections[kind].statuses.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></Field>
      <Field label="Current academic year" error={errors.is_current}>
        <label className="flex h-10 items-center gap-2 rounded-md border border-[#D6E1EE] px-3 text-sm"><input type="checkbox" checked={!!form.is_current} onChange={(e) => set("is_current", e.target.checked)} className="accent-[#102F59]" /> Mark as current</label>
      </Field>
    </>
  );
  if (kind === "batches") fields = (
    <>
      <Field label="Batch name" error={errors.name}><Input value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} required /></Field>
      <Field label="Batch code" error={errors.code}><Input value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className={inputClass} required /></Field>
      {relationField}
      <Field label="Academic year" error={errors.academic_year_id}>
        <select value={form.academic_year_id} onChange={(e) => set("academic_year_id", e.target.value)} className={selectClass}>{years.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
      </Field>
      <Field label="Admission year" error={errors.admission_year}><Input value={form.admission_year} onChange={(e) => set("admission_year", e.target.value)} placeholder="e.g. 2027-29" className={inputClass} required /></Field>
      <Field label="Status" error={errors.status}><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}>{sections[kind].statuses.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></Field>
      <Field label="Start date" error={errors.start_date}><Input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="Expected completion" error={errors.expected_completion_date}><Input type="date" value={form.expected_completion_date} onChange={(e) => set("expected_completion_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="Description" error={errors.description} wide><Textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} className="min-h-20 border-[#D6E1EE]" /></Field>
    </>
  );
  if (kind === "semesters") fields = (
    <>
      {relationField}
      <Field label="Batch" error={errors.batch_id}><select value={form.batch_id} onChange={(e) => set("batch_id", e.target.value)} className={selectClass}>{batches.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
      <Field label="Semester number" error={errors.number}><Input type="number" min="1" value={form.number} onChange={(e) => { const number = Number(e.target.value); setForm((f) => ({ ...f, number, name: `Semester ${number}` })); }} className={inputClass} required /></Field>
      <Field label="Semester name" error={errors.name}><Input value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} required /></Field>
      <Field label="Start date" error={errors.start_date}><Input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="End date" error={errors.end_date}><Input type="date" value={form.end_date} onChange={(e) => set("end_date", e.target.value)} className={inputClass} required /></Field>
      <Field label="Status" error={errors.status}><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}>{sections[kind].statuses.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></Field>
      <Field label="Current semester" error={errors.is_current}>
        <label className="flex h-10 items-center gap-2 rounded-md border border-[#D6E1EE] px-3 text-sm"><input type="checkbox" checked={!!form.is_current} onChange={(e) => set("is_current", e.target.checked)} className="accent-[#102F59]" /> Mark as current</label>
      </Field>
    </>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">{fields}</div>
      <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={busy} className="bg-[#102F59] hover:bg-[#0d2544]">{busy && <Loader2 className="animate-spin" />} Save {sections[kind].singular.toLowerCase()}</Button></DialogFooter>
    </form>
  );
}

function rowTitle(kind, row) {
  if (kind === "semesters") return `${row.name} · ${row.batch?.code || "Batch"}`;
  return row.name;
}

function rowSubtitle(kind, row) {
  if (kind === "programmes") return `${row.code} · ${row.short_name}`;
  if (kind === "academic-years") return `${row.programme?.code || "Programme"} · ${formatDate(row.start_date)} – ${formatDate(row.end_date)}`;
  if (kind === "batches") return `${row.code} · ${row.programme?.code || "Programme"}`;
  return `${row.programme?.code || "Programme"} · ${formatDate(row.start_date)} – ${formatDate(row.end_date)}`;
}

function relationSummary(kind, row) {
  if (kind === "programmes") return `${row.academic_year_count || 0} years · ${row.batch_count || 0} batches · ${row.semester_count || 0} semesters`;
  if (kind === "academic-years") return `${row.batch_count || 0} associated batches`;
  if (kind === "batches") return `${row.student_count || 0} students · ${row.semester_count || 0} semesters · ${row.faculty_count || 0} faculty`;
  return `${row.subject_count || 0} configured subjects`;
}

function nextStatuses(kind, status) {
  if (kind === "programmes") return status === "active" ? ["inactive", "archived"] : status === "inactive" ? ["active", "archived"] : [];
  return { upcoming: ["active", "archived"], active: ["completed", "archived"], completed: ["archived"], archived: [] }[status] || [];
}

export default function AcademicConfiguration({ kind }) {
  const config = sections[kind];
  const Icon = config.icon;
  const [summary, setSummary] = useState(null);
  const [meta, setMeta] = useState(null);
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [applied, setApplied] = useState({ search: "", status_filter: "" });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [statusAction, setStatusAction] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const loadMeta = useCallback(() => {
    Promise.all([api.get("/admin/academic/summary"), api.get("/admin/academic/meta")])
      .then(([summaryResult, metaResult]) => { setSummary(summaryResult.data.summary); setMeta(metaResult.data); })
      .catch((e) => toast.error(errText(e)));
  }, []);
  useEffect(loadMeta, [loadMeta]);

  const load = useCallback(() => {
    setData(null);
    api.get(`/admin/academic/${kind}`, { params: { ...applied, page, page_size: 10 } })
      .then(({ data: result }) => setData(result))
      .catch((e) => { toast.error(errText(e)); setData({ [config.responseKey]: [], pagination: { page: 1, pages: 1, total: 0 } }); });
  }, [kind, config.responseKey, applied, page]);
  useEffect(load, [load]);

  const rows = data?.[config.responseKey] || [];
  const currentInitial = useMemo(() => editing === "new" ? initialForm(kind, meta) : editing, [editing, kind, meta]);

  const save = async (form) => {
    setBusy(true); setErrors({});
    try {
      const path = `/admin/academic/${kind}${editing?.id ? `/${editing.id}` : ""}`;
      if (editing?.id) await api.put(path, form); else await api.post(path, form);
      toast.success(`${config.singular} ${editing?.id ? "updated" : "created"}.`);
      setEditing(null); load(); loadMeta();
    } catch (e) {
      setErrors(e?.response?.data?.detail?.errors || {});
      toast.error(errText(e, "Please review the highlighted information."));
    } finally { setBusy(false); }
  };

  const changeStatus = async () => {
    setBusy(true);
    try {
      await api.patch(`/admin/academic/${kind}/${statusAction.row.id}/status`, { status: statusAction.status });
      toast.success(`${config.singular} marked ${statusAction.status}.`);
      setStatusAction(null); load(); loadMeta();
    } catch (e) { toast.error(errText(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader eyebrow="Academic Configuration" title={config.title} subtitle={config.description}
        actions={<Button onClick={() => { setErrors({}); setEditing("new"); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Add {config.singular.toLowerCase()}</Button>} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(([key, label, CardIcon], index) => <StatCard key={key} label={label} value={summary?.[key] ?? "—"} icon={CardIcon} accent={index === 0} />)}
      </div>

      <div className="mb-5 flex gap-2 overflow-x-auto rounded-2xl border border-[#D6E1EE] bg-white p-2">
        {Object.entries(sections).map(([slug, item]) => {
          const TabIcon = item.icon;
          return <Button key={slug} asChild variant={slug === kind ? "default" : "ghost"} className={slug === kind ? "bg-[#102F59] hover:bg-[#0d2544]" : "text-[#4778AD]"}><Link to={`/admin/${slug}`}><TabIcon /> {item.title}</Link></Button>;
        })}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied({ search, status_filter: statusFilter }); }} className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#D6E1EE] bg-white p-4 sm:flex-row">
        <div className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-[#4778AD]" /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${config.title.toLowerCase()}`} className="h-10 rounded-xl border-[#D6E1EE] pl-9" /></div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status filter" className={`${selectClass} sm:w-48`}><option value="">All statuses</option>{config.statuses.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select>
        <Button type="submit" className="bg-[#4778AD] hover:bg-[#3d6998]">Apply</Button>
        <Button type="button" variant="outline" onClick={() => { setSearch(""); setStatusFilter(""); setApplied({ search: "", status_filter: "" }); setPage(1); }} aria-label="Clear filters"><FilterX /></Button>
      </form>

      {!data ? <Spinner label={`Loading ${config.title.toLowerCase()}`} /> : rows.length === 0 ? (
        <EmptyState icon={Icon} title={`No ${config.title.toLowerCase()} found`} description="No records match the current filters." />
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white">
            <Table>
              <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">{config.singular}</TableHead><TableHead>Dates / duration</TableHead><TableHead>Relationships</TableHead><TableHead>Status</TableHead><TableHead className="pr-4 text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="px-4"><div className="font-semibold text-[#102F59]">{rowTitle(kind, row)}</div><div className="mt-0.5 text-xs text-[#4778AD]">{rowSubtitle(kind, row)}</div></TableCell>
                  <TableCell className="text-sm text-[#172B45]">{kind === "programmes" ? `${row.duration} · ${row.total_semesters} semesters${row.total_credits != null ? ` · ${row.total_credits} credits` : ""}` : kind === "batches" ? `${formatDate(row.start_date)} – ${formatDate(row.expected_completion_date)}` : `${formatDate(row.start_date)} – ${formatDate(row.end_date)}`}</TableCell>
                  <TableCell className="text-sm text-[#4778AD]">{relationSummary(kind, row)}</TableCell>
                  <TableCell><div className="flex flex-wrap gap-1"><StatusBadge tone={tone[row.status]}>{titleCase(row.status)}</StatusBadge>{row.is_current && <StatusBadge tone="gold"><CheckCircle2 className="h-3 w-3" /> Current</StatusBadge>}</div></TableCell>
                  <TableCell className="pr-4"><div className="flex flex-wrap justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => setViewing(row)}><Eye /> View</Button><Button variant="ghost" size="sm" onClick={() => { setErrors({}); setEditing(row); }}><Edit3 /> Edit</Button>{nextStatuses(kind, row.status).map((status) => <Button key={status} variant="ghost" size="sm" onClick={() => setStatusAction({ row, status })} className={status === "archived" ? "text-[#b23a52]" : "text-[#102F59]"}>{status === "archived" && <Archive />} {titleCase(status)}</Button>)}</div></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
          <div className="mt-4 flex items-center justify-between"><p className="text-sm text-[#4778AD]">{data.pagination.total} records</p><div className="flex items-center gap-2"><Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage((v) => v - 1)}><ChevronLeft /></Button><span className="text-sm">Page {page} of {data.pagination.pages}</span><Button variant="outline" size="icon" disabled={page >= data.pagination.pages} onClick={() => setPage((v) => v + 1)}><ChevronRight /></Button></div></div>
        </>
      )}

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.id ? `Edit ${config.singular.toLowerCase()}` : `Add ${config.singular.toLowerCase()}`}</DialogTitle><DialogDescription>Maintain this record and its academic relationships.</DialogDescription></DialogHeader>
          {editing && <AcademicForm kind={kind} initial={currentInitial} meta={meta} errors={errors} busy={busy} onSubmit={save} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{viewing && rowTitle(kind, viewing)}</DialogTitle><DialogDescription>{viewing && rowSubtitle(kind, viewing)}</DialogDescription></DialogHeader>
          {viewing && <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Status</div><div className="mt-1 font-medium text-[#102F59]">{titleCase(viewing.status)}{viewing.is_current ? " · Current" : ""}</div></div><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Relationships</div><div className="mt-1 font-medium text-[#102F59]">{relationSummary(kind, viewing)}</div></div><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Created</div><div className="mt-1 font-medium text-[#102F59]">{formatDate(viewing.created_at?.slice(0, 10))}</div></div><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Last updated</div><div className="mt-1 font-medium text-[#102F59]">{formatDate(viewing.updated_at?.slice(0, 10))}</div></div></div>}
          <DialogFooter><Button variant="outline" onClick={() => setViewing(null)}>Close</Button><Button onClick={() => { setEditing(viewing); setViewing(null); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Edit3 /> Edit</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!statusAction} onOpenChange={(open) => !open && setStatusAction(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Change {config.singular.toLowerCase()} status?</AlertDialogTitle><AlertDialogDescription>{statusAction && `${rowTitle(kind, statusAction.row)} will be marked ${statusAction.status}. Existing relationships and historical records will be preserved.`}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={changeStatus} disabled={busy} className={statusAction?.status === "archived" ? "bg-[#b23a52] hover:bg-[#9a3146]" : "bg-[#102F59] hover:bg-[#0d2544]"}>{busy && <Loader2 className="animate-spin" />} Confirm change</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ProgrammesPage() { return <AcademicConfiguration kind="programmes" />; }
export function AcademicYearsPage() { return <AcademicConfiguration kind="academic-years" />; }
export function BatchesPage() { return <AcademicConfiguration kind="batches" />; }
export function SemestersPage() { return <AcademicConfiguration kind="semesters" />; }

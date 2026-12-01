import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Archive, BookOpen, ChevronLeft, ChevronRight, Edit3, Eye,
  FolderCog, Layers, ListChecks, Loader2, Plus, Search, Trash2,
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

const tabs = [
  ["subjects", "Subject Catalogue", BookOpen],
  ["compulsory-subjects", "Semester Allocation", Layers],
  ["elective-subjects", "Elective Configuration", ListChecks],
  ["credit-configuration", "Credit Summary", FolderCog],
];
const inputClass = "h-10 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]";
const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const titleCase = (value) => String(value || "—").replaceAll("_", " ").replace(/\b\w/g, (v) => v.toUpperCase());
const dateLabel = (value) => value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "—";

function Field({ label, error, children, wide }) {
  return <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}><Label className="text-[#172B45]">{label}</Label>{children}{error && <p className="text-xs text-[#b23a52]">{error}</p>}</div>;
}

function FilterBar({ children }) {
  return <div className="mb-5 grid gap-3 rounded-2xl border border-[#D6E1EE] bg-white p-4 md:grid-cols-2 xl:grid-cols-5">{children}</div>;
}

function SubjectForm({ initial, meta, errors, busy, onSave, onCancel }) {
  const blank = {
    code: "", name: "", short_name: "", description: "",
    programme_id: meta.programmes?.[0]?.id || "", category: "compulsory",
    credits: 0, status: "active",
  };
  const [form, setForm] = useState(initial || blank);
  useEffect(() => setForm(initial || blank), [initial]);
  const set = (key, value) => setForm((row) => ({ ...row, [key]: value }));
  return <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
    <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
      <Field label="Subject code" error={errors.code}><Input value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className={inputClass} /></Field>
      <Field label="Programme" error={errors.programme_id}><select value={form.programme_id} onChange={(e) => set("programme_id", e.target.value)} className={selectClass}>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}</select></Field>
      <Field label="Subject name" error={errors.name} wide><Input value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} /></Field>
      <Field label="Short name" error={errors.short_name}><Input value={form.short_name} onChange={(e) => set("short_name", e.target.value)} className={inputClass} /></Field>
      <Field label="Category" error={errors.category}><select value={form.category} onChange={(e) => set("category", e.target.value)} className={selectClass}>{meta.categories.map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}</select></Field>
      <Field label="Catalogue credits" error={errors.credits}><Input type="number" min="0" value={form.credits} onChange={(e) => set("credits", Number(e.target.value))} className={inputClass} /></Field>
      <Field label="Status" error={errors.status}><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></Field>
      <Field label="Description" error={errors.description} wide><Textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} className="min-h-24 border-[#D6E1EE]" /></Field>
    </div>
    <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button disabled={busy} className="bg-[#102F59] hover:bg-[#0d2544]">{busy && <Loader2 className="animate-spin" />} Save subject</Button></DialogFooter>
  </form>;
}

function OfferingFilters({ meta, filters, setFilters }) {
  const years = meta.academic_years.filter((row) => !filters.programme_id || row.programme_id === filters.programme_id);
  const batches = meta.batches.filter((row) => (!filters.programme_id || row.programme_id === filters.programme_id) && (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id));
  const semesters = meta.semesters.filter((row) => !filters.batch_id || row.batch_id === filters.batch_id);
  const set = (key, value) => setFilters((current) => {
    const next = { ...current, [key]: value };
    if (key === "programme_id") Object.assign(next, { academic_year_id: "", batch_id: "", semester_id: "" });
    if (key === "academic_year_id") Object.assign(next, { batch_id: "", semester_id: "" });
    if (key === "batch_id") next.semester_id = "";
    return next;
  });
  return <>
    <select value={filters.programme_id} onChange={(e) => set("programme_id", e.target.value)} className={selectClass}><option value="">All programmes</option>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}</select>
    <select value={filters.academic_year_id} onChange={(e) => set("academic_year_id", e.target.value)} className={selectClass}><option value="">All academic years</option>{years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
    <select value={filters.batch_id} onChange={(e) => set("batch_id", e.target.value)} className={selectClass}><option value="">All batches</option>{batches.map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}</select>
    <select value={filters.semester_id} onChange={(e) => set("semester_id", e.target.value)} className={selectClass}><option value="">All semesters</option>{semesters.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
  </>;
}

function AllocationForm({ initial, meta, groups, errors, busy, defaultClassification, onSave, onCancel }) {
  const [form, setForm] = useState(initial || {
    programme_id: meta.programmes?.[0]?.id || "", academic_year_id: "",
    batch_id: "", semester_id: "", subject_id: "",
    classification: defaultClassification || "compulsory", credits: 0,
    status: "active", elective_group_id: null,
  });
  const set = (key, value) => setForm((row) => {
    const next = { ...row, [key]: value };
    if (key === "subject_id") {
      const subject = meta.catalogue.find((item) => item.id === value);
      if (subject) next.credits = subject.credits;
    }
    if (key === "classification" && value !== "elective") next.elective_group_id = null;
    return next;
  });
  const years = meta.academic_years.filter((row) => row.programme_id === form.programme_id);
  const batches = meta.batches.filter((row) => row.programme_id === form.programme_id && (!form.academic_year_id || row.academic_year_id === form.academic_year_id));
  const semesters = meta.semesters.filter((row) => row.batch_id === form.batch_id);
  return <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
    <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
      <Field label="Programme" error={errors.programme_id}><select value={form.programme_id} onChange={(e) => set("programme_id", e.target.value)} className={selectClass}>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}</select></Field>
      <Field label="Academic year" error={errors.academic_year_id}><select value={form.academic_year_id} onChange={(e) => set("academic_year_id", e.target.value)} className={selectClass}><option value="">Select</option>{years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
      <Field label="Batch" error={errors.batch_id}><select value={form.batch_id} onChange={(e) => set("batch_id", e.target.value)} className={selectClass}><option value="">Select</option>{batches.map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}</select></Field>
      <Field label="Semester" error={errors.semester_id}><select value={form.semester_id} onChange={(e) => set("semester_id", e.target.value)} className={selectClass}><option value="">Select</option>{semesters.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
      <Field label="Catalogue subject" error={errors.subject_id} wide><select value={form.subject_id} onChange={(e) => set("subject_id", e.target.value)} className={selectClass}><option value="">Select an existing subject</option>{meta.catalogue.filter((row) => row.programme_id === form.programme_id && row.status === "active").map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name} ({row.credits} cr)</option>)}</select></Field>
      <Field label="Classification" error={errors.classification}><select value={form.classification} onChange={(e) => set("classification", e.target.value)} className={selectClass}>{meta.classifications.map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}</select></Field>
      <Field label="Allocation credits" error={errors.credits}><Input type="number" min="0" value={form.credits} onChange={(e) => set("credits", Number(e.target.value))} className={inputClass} /></Field>
      {form.classification === "elective" && <Field label="Elective group" error={errors.elective_group_id}><select value={form.elective_group_id || ""} onChange={(e) => set("elective_group_id", e.target.value || null)} className={selectClass}><option value="">Select group</option>{groups.filter((row) => row.semester_id === form.semester_id).map((row) => <option key={row.id} value={row.id}>{row.name} · choose {row.required_selections}</option>)}</select></Field>}
      <Field label="Allocation status" error={errors.status}><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
    </div>
    <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button disabled={busy} className="bg-[#102F59] hover:bg-[#0d2544]">{busy && <Loader2 className="animate-spin" />} Save allocation</Button></DialogFooter>
  </form>;
}

export default function SubjectCreditManagement({ section = "subjects" }) {
  const [meta, setMeta] = useState(null);
  const [summary, setSummary] = useState(null);
  const [subjects, setSubjects] = useState(null);
  const [allocations, setAllocations] = useState(null);
  const [groups, setGroups] = useState([]);
  const [credits, setCredits] = useState(null);
  const [filters, setFilters] = useState({ programme_id: "", academic_year_id: "", batch_id: "", semester_id: "" });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const loadBase = useCallback(async () => {
    try {
      const [metaResult, summaryResult, catalogueResult] = await Promise.all([
        api.get("/admin/subjects/meta"), api.get("/admin/subjects/summary"),
        api.get("/admin/subjects", { params: { page: 1, page_size: 100 } }),
      ]);
      setMeta({ ...metaResult.data, catalogue: catalogueResult.data.subjects });
      setSummary(summaryResult.data.summary);
    } catch (error) { toast.error(errText(error)); }
  }, []);
  useEffect(() => { loadBase(); }, [loadBase]);

  const loadCatalogue = useCallback(() => {
    setSubjects(null);
    api.get("/admin/subjects", { params: { search, category, status_filter: statusFilter, page, page_size: 10 } })
      .then(({ data }) => setSubjects(data)).catch((error) => toast.error(errText(error)));
  }, [search, category, statusFilter, page]);
  useEffect(() => { if (section === "subjects") loadCatalogue(); }, [section, loadCatalogue]);

  const loadOffering = useCallback(() => {
    Promise.all([
      api.get("/admin/subjects/allocations/list", { params: filters }),
      api.get("/admin/subjects/elective-groups/list", { params: filters }),
      api.get("/admin/subjects/credits/summary", { params: filters }),
    ]).then(([allocationResult, groupResult, creditResult]) => {
      setAllocations(allocationResult.data.allocations);
      setGroups(groupResult.data.elective_groups);
      setCredits(creditResult.data.credits);
    }).catch((error) => toast.error(errText(error)));
  }, [filters]);
  useEffect(() => { if (section !== "subjects") loadOffering(); }, [section, loadOffering]);

  const saveSubject = async (form) => {
    setBusy(true); setErrors({});
    try {
      if (editing?.id) await api.put(`/admin/subjects/${editing.id}`, form);
      else await api.post("/admin/subjects", form);
      toast.success(`Subject ${editing?.id ? "updated" : "created"}.`);
      setEditing(null); loadCatalogue(); loadBase();
    } catch (error) { setErrors(error?.response?.data?.detail?.errors || {}); toast.error(errText(error)); }
    finally { setBusy(false); }
  };

  const saveAllocation = async (form) => {
    setBusy(true); setErrors({});
    try {
      if (editing?.id) await api.put(`/admin/subjects/allocations/${editing.id}`, form);
      else await api.post("/admin/subjects/allocations", form);
      toast.success(`Allocation ${editing?.id ? "updated" : "created"}.`);
      setEditing(null); loadOffering(); loadBase();
    } catch (error) { setErrors(error?.response?.data?.detail?.errors || {}); toast.error(errText(error)); }
    finally { setBusy(false); }
  };

  const saveGroup = async (group) => {
    setBusy(true);
    try {
      await api.put("/admin/subjects/elective-groups/configure", group);
      toast.success("Elective selection rule saved."); setEditing(null); loadOffering();
    } catch (error) { setErrors(error?.response?.data?.detail?.errors || {}); toast.error(errText(error)); }
    finally { setBusy(false); }
  };

  const removeAllocation = async () => {
    setBusy(true);
    try { await api.delete(`/admin/subjects/allocations/${removing.id}`); toast.success("Allocation removed."); setRemoving(null); loadOffering(); loadBase(); }
    catch (error) { toast.error(errText(error)); } finally { setBusy(false); }
  };

  const currentTab = tabs.find(([slug]) => slug === section) || tabs[0];
  const rows = useMemo(() => (allocations || []).filter((row) => section !== "elective-subjects" || row.classification === "elective"), [allocations, section]);
  if (!meta) return <Spinner label="Loading subject configuration" />;

  const action = section === "subjects"
    ? <Button onClick={() => { setErrors({}); setEditing("new"); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Add subject</Button>
    : section === "elective-subjects"
      ? <Button onClick={() => { setErrors({}); setEditing({ kind: "group" }); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Configure group</Button>
      : section !== "credit-configuration" && <Button onClick={() => { setErrors({}); setEditing("new"); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Add allocation</Button>;

  return <div>
    <PageHeader eyebrow="Academic Configuration" title={currentTab[1]}
      subtitle="Manage the reusable subject catalogue, semester offerings, elective rules and calculated credit requirements."
      actions={action} />

    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Catalogue subjects" value={summary?.catalogue_subjects ?? "—"} icon={BookOpen} accent />
      <StatCard label="Active allocations" value={summary?.active_allocations ?? "—"} icon={Layers} />
      <StatCard label="Compulsory credits" value={summary?.compulsory_credits ?? "—"} icon={ListChecks} hint="Across active offerings" />
      <StatCard label="Elective option credits" value={summary?.elective_credits ?? "—"} icon={FolderCog} hint="Across active offerings" />
    </div>

    <div className="mb-5 flex gap-2 overflow-x-auto rounded-2xl border border-[#D6E1EE] bg-white p-2">
      {tabs.map(([slug, label, Icon]) => <Button key={slug} asChild variant={slug === section ? "default" : "ghost"} className={slug === section ? "bg-[#102F59] hover:bg-[#0d2544]" : "text-[#4778AD]"}><Link to={`/admin/${slug}`}><Icon /> {label}</Link></Button>)}
    </div>

    {section === "subjects" ? <>
      <FilterBar>
        <div className="relative xl:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-[#4778AD]" /><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search by code or name" className="h-10 pl-9" /></div>
        <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className={selectClass}><option value="">All categories</option>{meta.categories.map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}</select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className={selectClass}><option value="">All statuses</option>{meta.statuses.map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}</select>
      </FilterBar>
      {!subjects ? <Spinner label="Loading subjects" /> : subjects.subjects.length === 0 ? <EmptyState icon={BookOpen} title="No subjects found" description="No catalogue records match the current filters." /> :
        <><div className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white"><Table>
          <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">Code & subject</TableHead><TableHead>Programme</TableHead><TableHead>Category</TableHead><TableHead>Credits</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead><TableHead className="pr-4 text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>{subjects.subjects.map((row) => <TableRow key={row.id}>
            <TableCell className="px-4"><div className="font-mono text-xs text-[#C99A35]">{row.code}</div><div className="font-semibold text-[#102F59]">{row.name}</div><div className="text-xs text-[#4778AD]">{row.short_name}</div></TableCell>
            <TableCell className="text-sm">{row.programme?.code || "—"}</TableCell><TableCell><StatusBadge tone={row.category === "elective" ? "gold" : "info"}>{titleCase(row.category)}</StatusBadge></TableCell>
            <TableCell className="font-semibold text-[#102F59]">{row.credits}</TableCell><TableCell><StatusBadge tone={row.status === "active" ? "success" : row.status === "archived" ? "danger" : "muted"}>{titleCase(row.status)}</StatusBadge></TableCell>
            <TableCell className="text-sm text-[#4778AD]">{dateLabel(row.created_at)}</TableCell>
            <TableCell className="pr-4"><div className="flex justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => setViewing(row)}><Eye /> View</Button><Button variant="ghost" size="sm" onClick={() => { setErrors({}); setEditing(row); }}><Edit3 /> Edit</Button>{row.status !== "archived" && <Button variant="ghost" size="sm" className="text-[#b23a52]" onClick={async () => { await api.patch(`/admin/subjects/${row.id}/status`, { status: "archived" }); loadCatalogue(); loadBase(); }}><Archive /> Archive</Button>}</div></TableCell>
          </TableRow>)}</TableBody>
        </Table></div><div className="mt-4 flex items-center justify-between"><p className="text-sm text-[#4778AD]">{subjects.pagination.total} subjects</p><div className="flex items-center gap-2"><Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft /></Button><span className="text-sm">Page {page} of {subjects.pagination.pages}</span><Button variant="outline" size="icon" disabled={page >= subjects.pagination.pages} onClick={() => setPage((value) => value + 1)}><ChevronRight /></Button></div></div></>}
    </> : <>
      <FilterBar><OfferingFilters meta={meta} filters={filters} setFilters={setFilters} /></FilterBar>
      {section === "credit-configuration" ? <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Compulsory credits" value={credits?.compulsory ?? 0} icon={ListChecks} accent />
          <StatCard label="Required electives" value={credits?.required_elective_count ?? 0} icon={BookOpen} />
          <StatCard label="Required elective credits" value={credits?.required_elective_credits ?? 0} icon={Layers} />
          <StatCard label="Automatic semester total" value={credits?.semester_total ?? 0} icon={FolderCog} hint="Compulsory + required elective credits" />
        </div>
        {!!credits?.inconsistencies?.length && <div className="flex gap-3 rounded-2xl border border-[#e8c77d] bg-[#fff8e8] p-4 text-sm text-[#8a6718]"><AlertTriangle className="h-5 w-5 shrink-0" /><div><div className="font-semibold">Credit inconsistencies detected</div><div>{credits.inconsistencies.length} allocation(s) differ from their catalogue credit value and should be corrected.</div></div></div>}
        <div className="rounded-2xl border border-[#D6E1EE] bg-white p-6"><h2 className="font-serif-display text-2xl font-semibold text-[#102F59]">Programme credit view</h2><p className="mt-2 text-sm text-[#4778AD]">The selected offering contributes <strong className="text-[#102F59]">{credits?.programme_total ?? 0} required credits</strong>. Elective options expose {credits?.elective_options ?? 0} credits in total, while only configured selections contribute to the automatic total.</p></div>
      </div> : <>
        {section === "elective-subjects" && <div className="mb-5 grid gap-3 md:grid-cols-2">{groups.map((group) => <div key={group.id} className="rounded-2xl border border-[#D6E1EE] bg-white p-5"><div className="flex items-start justify-between"><div><div className="font-semibold text-[#102F59]">{group.name}</div><div className="mt-1 text-sm text-[#4778AD]">Students must choose {group.required_selections} subject{group.required_selections === 1 ? "" : "s"}.</div></div><Button variant="ghost" size="sm" onClick={() => setEditing({ kind: "group", ...group })}><Edit3 /> Edit</Button></div></div>)}</div>}
        {!allocations ? <Spinner label="Loading allocations" /> : rows.length === 0 ? <EmptyState icon={Layers} title="No allocations found" description="Select an offering or add a catalogue subject to a semester." /> :
          <div className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white"><Table>
            <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">Subject</TableHead><TableHead>Offering</TableHead><TableHead>Classification</TableHead><TableHead>Credits</TableHead><TableHead>Status</TableHead><TableHead className="pr-4 text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((row) => <TableRow key={row.id}>
              <TableCell className="px-4"><div className="font-mono text-xs text-[#C99A35]">{row.subject?.code}</div><div className="font-semibold text-[#102F59]">{row.subject?.name}</div></TableCell>
              <TableCell className="text-sm"><div>{row.academic_year?.name} · {row.batch?.code}</div><div className="text-xs text-[#4778AD]">{row.semester?.name}</div></TableCell>
              <TableCell><StatusBadge tone={row.classification === "elective" ? "gold" : "info"}>{titleCase(row.classification)}</StatusBadge>{row.elective_group && <div className="mt-1 text-xs text-[#4778AD]">{row.elective_group.name}</div>}</TableCell>
              <TableCell><span className="font-semibold text-[#102F59]">{row.credits}</span>{!row.credit_consistent && <AlertTriangle className="ml-1 inline h-4 w-4 text-[#b23a52]" />}</TableCell>
              <TableCell><StatusBadge tone={row.status === "active" ? "success" : "muted"}>{titleCase(row.status)}</StatusBadge></TableCell>
              <TableCell className="pr-4"><div className="flex justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => { setErrors({}); setEditing(row); }}><Edit3 /> Edit</Button><Button variant="ghost" size="sm" className="text-[#b23a52]" onClick={() => setRemoving(row)}><Trash2 /> Remove</Button></div></TableCell>
            </TableRow>)}</TableBody>
          </Table></div>}
      </>}
    </>}

    <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
      <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{editing?.kind === "group" ? "Elective group configuration" : section === "subjects" ? `${editing?.id ? "Edit" : "Add"} subject` : `${editing?.id ? "Edit" : "Add"} semester allocation`}</DialogTitle><DialogDescription>Changes affect future registrations only; existing student snapshots remain unchanged.</DialogDescription></DialogHeader>
        {editing && (editing.kind === "group" ? <GroupEditor initial={editing} meta={meta} filters={filters} errors={errors} busy={busy} onSave={saveGroup} onCancel={() => setEditing(null)} /> : section === "subjects" ? <SubjectForm initial={editing === "new" ? null : editing} meta={meta} errors={errors} busy={busy} onSave={saveSubject} onCancel={() => setEditing(null)} /> : <AllocationForm initial={editing === "new" ? null : editing} meta={meta} groups={groups} errors={errors} busy={busy} defaultClassification={section === "elective-subjects" ? "elective" : "compulsory"} onSave={saveAllocation} onCancel={() => setEditing(null)} />)}
      </DialogContent>
    </Dialog>

    <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}><DialogContent><DialogHeader><DialogTitle>{viewing?.name}</DialogTitle><DialogDescription>{viewing?.code} · {viewing?.short_name}</DialogDescription></DialogHeader>{viewing && <div className="space-y-3 text-sm"><p className="text-[#4778AD]">{viewing.description || "No description provided."}</p><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Category</div><div className="font-medium text-[#102F59]">{titleCase(viewing.category)}</div></div><div className="rounded-xl bg-[#F4F8FC] p-3"><div className="text-xs uppercase text-[#4778AD]">Credits</div><div className="font-medium text-[#102F59]">{viewing.credits}</div></div></div></div>}<DialogFooter><Button variant="outline" onClick={() => setViewing(null)}>Close</Button></DialogFooter></DialogContent></Dialog>

    <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove semester allocation?</AlertDialogTitle><AlertDialogDescription>The allocation can be removed only when no historical student enrollment snapshot references it. Otherwise, edit it and mark it inactive.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={removeAllocation} disabled={busy} className="bg-[#b23a52] hover:bg-[#9a3146]">{busy && <Loader2 className="animate-spin" />} Remove allocation</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function GroupEditor({ initial, meta, filters, errors, busy, onSave, onCancel }) {
  const [form, setForm] = useState({
    id: initial.id || null, name: initial.name || "General electives",
    programme_id: initial.programme_id || filters.programme_id || meta.programmes[0]?.id || "",
    academic_year_id: initial.academic_year_id || filters.academic_year_id || "",
    batch_id: initial.batch_id || filters.batch_id || "",
    semester_id: initial.semester_id || filters.semester_id || "",
    required_selections: initial.required_selections ?? 1, status: initial.status || "active",
  });
  const set = (key, value) => setForm((row) => ({ ...row, [key]: value }));
  return <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}><div className="grid gap-4 sm:grid-cols-2">
    <Field label="Group name" error={errors.name} wide><Input value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} /></Field>
    <Field label="Programme"><select value={form.programme_id} onChange={(e) => set("programme_id", e.target.value)} className={selectClass}>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}</select></Field>
    <Field label="Academic year"><select value={form.academic_year_id} onChange={(e) => set("academic_year_id", e.target.value)} className={selectClass}><option value="">Select</option>{meta.academic_years.filter((row) => row.programme_id === form.programme_id).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
    <Field label="Batch"><select value={form.batch_id} onChange={(e) => set("batch_id", e.target.value)} className={selectClass}><option value="">Select</option>{meta.batches.filter((row) => row.academic_year_id === form.academic_year_id).map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}</select></Field>
    <Field label="Semester"><select value={form.semester_id} onChange={(e) => set("semester_id", e.target.value)} className={selectClass}><option value="">Select</option>{meta.semesters.filter((row) => row.batch_id === form.batch_id).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
    <Field label="Required elective selections"><Input type="number" min="0" value={form.required_selections} onChange={(e) => set("required_selections", Number(e.target.value))} className={inputClass} /></Field>
    <Field label="Status"><select value={form.status} onChange={(e) => set("status", e.target.value)} className={selectClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
  </div><DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button disabled={busy} className="bg-[#102F59] hover:bg-[#0d2544]">{busy && <Loader2 className="animate-spin" />} Save rule</Button></DialogFooter></form>;
}

export function SubjectsPage() { return <SubjectCreditManagement section="subjects" />; }
export function CompulsorySubjectsPage() { return <SubjectCreditManagement section="compulsory-subjects" />; }
export function ElectiveSubjectsPage() { return <SubjectCreditManagement section="elective-subjects" />; }
export function CreditConfigurationPage() { return <SubjectCreditManagement section="credit-configuration" />; }

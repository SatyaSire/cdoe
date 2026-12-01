import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, BookOpen, Check, ChevronDown, Clock3, Eye, FileText,
  History, Loader2, MoveDown, MoveUp, Pencil, Plus, RotateCcw, Send,
} from "lucide-react";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader, StatCard } from "@/components/common/DashboardBits";
import { EmptyState, Spinner } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const inputClass = "h-10 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]";
const statusTone = { draft: "info", published: "success", archived: "muted", missing: "danger" };
const statusLabel = { draft: "Draft", published: "Published", archived: "Archived", missing: "Not created" };
const blankFilters = { programme_id: "", academic_year_id: "", batch_id: "", semester_id: "", subject_id: "", status_filter: "" };
const formatDate = (value) => value
  ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value))
  : "—";

function Field({ label, children, wide = false }) {
  return <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}><Label className="text-[#172B45]">{label}</Label>{children}</div>;
}

function SummaryCard({ label, value, icon: Icon }) {
  return <StatCard label={label} value={value ?? 0} icon={Icon} />;
}

function SyllabusForm({ initial, meta, busy, onSave, onCancel }) {
  const defaultForm = {
    title: "", description: "", allocation_id: "", effective_academic_year_id: "",
    effective_date: new Date().toISOString().slice(0, 10),
  };
  const [form, setForm] = useState(initial ? {
    ...defaultForm, ...initial,
    effective_academic_year_id: initial.effective_academic_year_id || initial.allocation?.academic_year_id || "",
    effective_date: initial.effective_date || defaultForm.effective_date,
  } : defaultForm);
  const [selection, setSelection] = useState(() => initial?.allocation ? ({
    programme_id: initial.allocation.programme_id,
    academic_year_id: initial.allocation.academic_year_id,
    batch_id: initial.allocation.batch_id,
    semester_id: initial.allocation.semester_id,
  }) : { programme_id: "", academic_year_id: "", batch_id: "", semester_id: "" });
  const [availableAllocations, setAvailableAllocations] = useState([]);
  const [loadingAllocations, setLoadingAllocations] = useState(false);
  const [allocationError, setAllocationError] = useState("");

  useEffect(() => {
    setForm(initial ? {
      ...defaultForm, ...initial,
      effective_academic_year_id: initial.effective_academic_year_id || initial.allocation?.academic_year_id || "",
      effective_date: initial.effective_date || defaultForm.effective_date,
    } : {
      title: "", description: "", allocation_id: "", effective_academic_year_id: "",
      effective_date: new Date().toISOString().slice(0, 10),
    });
  }, [initial]);

  useEffect(() => {
    if (initial?.allocation && initial?.id) {
      setAvailableAllocations([{ ...initial.allocation, subject: initial.subject }]);
      return;
    }
    if (!selection.programme_id || !selection.academic_year_id || !selection.batch_id || !selection.semester_id) {
      setAvailableAllocations([]);
      return;
    }
    let active = true;
    setLoadingAllocations(true);
    setAllocationError("");
    api.get("/admin/subjects/allocations/list", { params: {
      programme_id: selection.programme_id,
      academic_year_id: selection.academic_year_id,
      batch_id: selection.batch_id,
      semester_id: selection.semester_id,
    } }).then(({ data }) => {
      if (active) setAvailableAllocations((data.allocations || []).filter((row) => row.status === "active" && row.subject));
    }).catch((error) => {
      if (active) setAllocationError(errText(error, "Unable to load subject allocations."));
    }).finally(() => {
      if (active) setLoadingAllocations(false);
    });
    return () => { active = false; };
  }, [initial, selection.programme_id, selection.academic_year_id, selection.batch_id, selection.semester_id]);

  const years = meta.academic_years.filter((row) => !selection.programme_id || row.programme_id === selection.programme_id);
  const batches = meta.batches.filter((row) => (!selection.programme_id || row.programme_id === selection.programme_id)
    && (!selection.academic_year_id || row.academic_year_id === selection.academic_year_id));
  const semesters = meta.semesters.filter((row) => !selection.batch_id || row.batch_id === selection.batch_id);
  const setSelectionField = (field, value) => {
    const clear = {
      programme_id: ["academic_year_id", "batch_id", "semester_id"],
      academic_year_id: ["batch_id", "semester_id"],
      batch_id: ["semester_id"],
      semester_id: [],
    };
    setSelection((current) => {
      const next = { ...current, [field]: value };
      clear[field].forEach((key) => { next[key] = ""; });
      return next;
    });
    setForm((current) => ({
      ...current,
      allocation_id: "",
      effective_academic_year_id: field === "academic_year_id" ? value
        : field === "programme_id" ? "" : current.effective_academic_year_id,
    }));
  };
  const isEditing = Boolean(initial?.id);

  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
    <div className="grid max-h-[65vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
      {!isEditing && <>
        <Field label="1. Programme"><select required value={selection.programme_id} onChange={(event) => setSelectionField("programme_id", event.target.value)} className={selectClass}>
          <option value="">Select programme</option>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}
        </select></Field>
        <Field label="2. Academic year"><select required disabled={!selection.programme_id} value={selection.academic_year_id} onChange={(event) => setSelectionField("academic_year_id", event.target.value)} className={selectClass}>
          <option value="">Select academic year</option>{years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
        <Field label="3. Batch"><select required disabled={!selection.academic_year_id} value={selection.batch_id} onChange={(event) => setSelectionField("batch_id", event.target.value)} className={selectClass}>
          <option value="">Select batch</option>{batches.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}
        </select></Field>
        <Field label="4. Semester"><select required disabled={!selection.batch_id} value={selection.semester_id} onChange={(event) => setSelectionField("semester_id", event.target.value)} className={selectClass}>
          <option value="">Select semester</option>{semesters.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
        <Field label="5. Subject allocation" wide>
          <select required disabled={loadingAllocations || !selection.semester_id} value={form.allocation_id}
            onChange={(event) => setForm((current) => ({ ...current, allocation_id: event.target.value }))}
            className={selectClass}>
            <option value="">{loadingAllocations ? "Loading available allocations…" : "Select an existing subject allocation"}</option>
            {availableAllocations.map((row) => <option key={row.id} value={row.id}>{row.subject.code} · {row.subject.name}</option>)}
          </select>
          {allocationError && <p className="text-xs text-[#b23a52]">{allocationError}</p>}
          {!loadingAllocations && selection.semester_id && !allocationError && availableAllocations.length === 0
            && <p className="text-xs text-[#4778AD]">No active subject allocations exist for this selection.</p>}
        </Field>
      </>}
      {isEditing && <Field label="Subject allocation" wide>
        <Input disabled value={`${initial.subject?.code || ""} · ${initial.subject?.name || ""}`} className={inputClass} />
      </Field>}
      <Field label="Syllabus title" wide><Input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} /></Field>
      <Field label="Description" wide><Textarea value={form.description || ""} onChange={(event) => setForm({ ...form, description: event.target.value })} className="min-h-24 border-[#D6E1EE]" /></Field>
      <Field label="Effective academic year"><select required value={form.effective_academic_year_id}
        onChange={(event) => setForm({ ...form, effective_academic_year_id: event.target.value })} className={selectClass}>
        <option value="">Select year</option>{years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></Field>
      <Field label="Effective date"><Input required type="date" value={form.effective_date || ""}
        onChange={(event) => setForm({ ...form, effective_date: event.target.value })} className={inputClass} /></Field>
    </div>
    <DialogFooter className="mt-6">
      <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      <Button disabled={busy || (!isEditing && !form.allocation_id)} className="bg-[#102F59] hover:bg-[#0d2544]">
        {busy && <Loader2 className="animate-spin" />} {isEditing ? "Save changes" : "Create draft"}
      </Button>
    </DialogFooter>
  </form>;
}

const entityDefaults = {
  unit: { number: 1, title: "", description: "", learning_objectives: [], estimated_teaching_hours: 0, display_order: 0 },
  chapter: { number: 1, title: "", description: "", learning_objectives: [], estimated_teaching_hours: 0, display_order: 0 },
  topic: { title: "", description: "", learning_objectives: [], estimated_teaching_hours: 0, display_order: 0 },
  subtopic: { title: "", description: "", display_order: 0 },
};

function EntityForm({ kind, initial, busy, onSave, onCancel }) {
  const [form, setForm] = useState(initial || entityDefaults[kind]);
  useEffect(() => setForm(initial || entityDefaults[kind]), [initial, kind]);
  const label = kind[0].toUpperCase() + kind.slice(1);
  return <form onSubmit={(event) => {
    event.preventDefault();
    const data = { ...form };
    if ("learning_objectives" in data) data.learning_objectives = String(data.learning_objectives || "").split("\n").map((row) => row.trim()).filter(Boolean);
    onSave(data);
  }}>
    <div className="grid gap-4 sm:grid-cols-2">
      {(kind === "unit" || kind === "chapter") && <Field label={`${label} number`}>
        <Input type="number" min="1" required value={form.number} onChange={(event) => setForm({ ...form, number: Number(event.target.value) })} className={inputClass} />
      </Field>}
      <Field label={`${label} title`} wide><Input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} /></Field>
      <Field label="Description" wide><Textarea value={form.description || ""} onChange={(event) => setForm({ ...form, description: event.target.value })} className="min-h-20 border-[#D6E1EE]" /></Field>
      {"learning_objectives" in form && <Field label="Learning objectives (one per line)" wide>
        <Textarea value={Array.isArray(form.learning_objectives) ? form.learning_objectives.join("\n") : form.learning_objectives || ""}
          onChange={(event) => setForm({ ...form, learning_objectives: event.target.value })} className="min-h-24 border-[#D6E1EE]" />
      </Field>}
      {"estimated_teaching_hours" in form && <Field label="Estimated teaching hours">
        <Input type="number" min="0" step="0.5" value={form.estimated_teaching_hours}
          onChange={(event) => setForm({ ...form, estimated_teaching_hours: Number(event.target.value) })} className={inputClass} />
      </Field>}
    </div>
    <DialogFooter className="mt-6">
      <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      <Button disabled={busy} className="bg-[#102F59] hover:bg-[#0d2544]">{busy && <Loader2 className="animate-spin" />} Save {label.toLowerCase()}</Button>
    </DialogFooter>
  </form>;
}

function MoveControls({ index, total, onMove }) {
  return <span className="inline-flex">
    <Button type="button" size="icon" variant="ghost" aria-label="Move up" disabled={index === 0} onClick={() => onMove(index, -1)} className="h-7 w-7"><MoveUp className="h-3.5 w-3.5" /></Button>
    <Button type="button" size="icon" variant="ghost" aria-label="Move down" disabled={index === total - 1} onClick={() => onMove(index, 1)} className="h-7 w-7"><MoveDown className="h-3.5 w-3.5" /></Button>
  </span>;
}

function SyllabusTree({ syllabus, busy, onEditNode, onAddNode, onNodeStatus, onReorder }) {
  const tree = syllabus.units || [];
  const move = (siblings, index, step, parent, childType) => {
    const target = index + step;
    if (target < 0 || target >= siblings.length) return;
    const ids = siblings.map((row) => row.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    onReorder(parent, childType, ids);
  };
  const actions = (node, kind, index, siblings, parent, childType) => <div onClick={(event) => event.stopPropagation()} className="flex items-center gap-1">
    <MoveControls index={index} total={siblings.length} onMove={(at, step) => move(siblings, at, step, parent, childType)} />
    <Button type="button" size="sm" variant="ghost" onClick={() => onEditNode(kind, node)} title={`Edit ${kind}`}><Pencil />Edit</Button>
    <Button type="button" size="sm" variant="ghost" disabled={busy}
      onClick={() => onNodeStatus(node, node.status === "archived" ? "active" : "archived")}
      className={node.status === "archived" ? "text-[#4778AD]" : "text-[#b23a52]"}>
      {node.status === "archived" ? <RotateCcw /> : <Archive />}{node.status === "archived" ? "Restore" : "Archive"}
    </Button>
  </div>;
  if (!tree.length) return <EmptyState icon={BookOpen} title="No units yet" description="Start structuring this syllabus with its first unit." action={
    <Button onClick={() => onAddNode("unit")} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus />Add first unit</Button>
  } />;

  return <div className="space-y-3">
    <div className="flex justify-end"><Button onClick={() => onAddNode("unit")} variant="outline" className="border-[#4778AD] text-[#102F59]"><Plus />Add unit</Button></div>
    {tree.map((unit, unitIndex) => <details key={unit.id} open className={`rounded-xl border ${unit.status === "archived" ? "border-[#D6E1EE] bg-[#F8FAFC]" : "border-[#D6E1EE] bg-white"}`}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#102F59]"><ChevronDown className="h-4 w-4" />Unit {unit.number}: {unit.title}
          {unit.status === "archived" && <StatusBadge>Archived</StatusBadge>}
        </span>
        {actions(unit, "unit", unitIndex, tree, null, "units")}
      </summary>
      <div className="space-y-3 border-t border-[#D6E1EE] p-4">
        {unit.description && <p className="text-sm text-[#4778AD]">{unit.description}</p>}
        <p className="text-xs text-[#4778AD]">{unit.estimated_teaching_hours} estimated hours{unit.learning_objectives?.length ? ` · ${unit.learning_objectives.length} learning objectives` : ""}</p>
        <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => onAddNode("chapter", unit)}><Plus />Add chapter</Button></div>
        {(unit.chapters || []).map((chapter, chapterIndex) => <details key={chapter.id} open className={`rounded-lg border p-3 ${chapter.status === "archived" ? "border-[#D6E1EE] bg-[#F8FAFC]" : "border-[#DCE7F4]"}`}>
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 text-sm font-medium text-[#102F59]"><ChevronDown className="h-3.5 w-3.5" />Chapter {chapter.number}: {chapter.title}
              {chapter.status === "archived" && <StatusBadge>Archived</StatusBadge>}
            </span>
            {actions(chapter, "chapter", chapterIndex, unit.chapters, unit.id, "chapters")}
          </summary>
          <div className="mt-3 space-y-3 border-t border-[#DCE7F4] pt-3">
            {chapter.description && <p className="text-sm text-[#4778AD]">{chapter.description}</p>}
            <p className="text-xs text-[#4778AD]">{chapter.estimated_teaching_hours} estimated hours{chapter.learning_objectives?.length ? ` · ${chapter.learning_objectives.length} learning objectives` : ""}</p>
            <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => onAddNode("topic", chapter)}><Plus />Add topic</Button></div>
            {(chapter.topics || []).map((topic, topicIndex) => <details key={topic.id} open className={`rounded-lg border p-3 ${topic.status === "archived" ? "border-[#D6E1EE] bg-[#F8FAFC]" : "border-[#D6E1EE] bg-[#F4F8FC]/60"}`}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 text-sm font-medium text-[#172B45]"><ChevronDown className="h-3.5 w-3.5" />{topic.title}
                  {topic.status === "archived" && <StatusBadge>Archived</StatusBadge>}
                </span>
                {actions(topic, "topic", topicIndex, chapter.topics, chapter.id, "topics")}
              </summary>
              <div className="mt-3 space-y-2 border-t border-[#D6E1EE] pt-3">
                {topic.description && <p className="text-sm text-[#4778AD]">{topic.description}</p>}
                <p className="text-xs text-[#4778AD]">{topic.estimated_teaching_hours} estimated hours{topic.learning_objectives?.length ? ` · ${topic.learning_objectives.length} learning objectives` : ""}</p>
                <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => onAddNode("subtopic", topic)}><Plus />Add subtopic</Button></div>
                {(topic.subtopics || []).map((subtopic, subtopicIndex) => <div key={subtopic.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${subtopic.status === "archived" ? "border-[#D6E1EE] bg-[#F8FAFC]" : "border-[#D6E1EE] bg-white"}`}>
                  <span className="text-sm text-[#172B45]">{subtopic.title}{subtopic.status === "archived" && <StatusBadge className="ml-2">Archived</StatusBadge>}</span>
                  {actions(subtopic, "subtopic", subtopicIndex, topic.subtopics, topic.id, "subtopics")}
                </div>)}
              </div>
            </details>)}
          </div>
        </details>)}
      </div>
    </details>)}
  </div>;
}

export default function SyllabusManagement() {
  const [meta, setMeta] = useState({ programmes: [], academic_years: [], batches: [], semesters: [], subjects: [] });
  const [filters, setFilters] = useState(blankFilters);
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const listRequest = useRef(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState(null);
  const [versions, setVersions] = useState([]);
  const [entityForm, setEntityForm] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const loadRows = useCallback(async (nextFilters = filters) => {
    const requestId = ++listRequest.current;
    setError("");
    try {
      const params = Object.fromEntries(Object.entries(nextFilters).filter(([, value]) => value));
      const { data } = await api.get("/admin/syllabuses", { params });
      if (requestId === listRequest.current) {
        setRows(data.syllabuses || []);
        setSummary(data.summary || {});
      }
    } catch (requestError) {
      if (requestId === listRequest.current) setError(errText(requestError, "Unable to load syllabus records."));
    } finally {
      if (requestId === listRequest.current) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    let active = true;
    Promise.all([api.get("/admin/syllabuses/meta"), api.get("/admin/syllabuses")])
      .then(([metaResponse, listResponse]) => {
        if (!active) return;
        setMeta(metaResponse.data);
        setRows(listResponse.data.syllabuses || []);
        setSummary(listResponse.data.summary || {});
      })
      .catch((requestError) => {
        if (active) setError(errText(requestError, "Unable to load syllabus management data."));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const academicYears = useMemo(() => meta.academic_years.filter((row) => !filters.programme_id || row.programme_id === filters.programme_id), [meta.academic_years, filters.programme_id]);
  const batches = useMemo(() => meta.batches.filter((row) => (!filters.programme_id || row.programme_id === filters.programme_id)
    && (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id)), [meta.batches, filters.programme_id, filters.academic_year_id]);
  const semesters = useMemo(() => meta.semesters.filter((row) => !filters.batch_id || row.batch_id === filters.batch_id), [meta.semesters, filters.batch_id]);
  const subjects = useMemo(() => meta.subjects.filter((row) => !filters.programme_id || row.programme_id === filters.programme_id), [meta.subjects, filters.programme_id]);

  const setFilter = (key, value) => {
    const clear = {
      programme_id: ["academic_year_id", "batch_id", "semester_id", "subject_id"],
      academic_year_id: ["batch_id", "semester_id", "subject_id"],
      batch_id: ["semester_id", "subject_id"],
      semester_id: ["subject_id"],
    };
    setFilters((current) => {
      const next = { ...current, [key]: value };
      (clear[key] || []).forEach((field) => { next[field] = ""; });
      return next;
    });
  };

  const refresh = async (filtersToUse = filters) => loadRows(filtersToUse);
  const openSyllabus = async (id) => {
    if (!id) return;
    setSaving(true);
    try {
      const [{ data }, versionResponse] = await Promise.all([
        api.get(`/admin/syllabuses/${id}`),
        api.get(`/admin/syllabuses/${id}/versions`),
      ]);
      setSelected(data.syllabus);
      setVersions(versionResponse.data.versions || []);
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to load this syllabus."));
    } finally {
      setSaving(false);
    }
  };

  const saveSyllabus = async (form) => {
    setSaving(true);
    try {
      const { data } = editing
        ? await api.put(`/admin/syllabuses/${editing.id}`, form)
        : await api.post("/admin/syllabuses", form);
      setFormOpen(false);
      setEditing(null);
      toast.success(editing ? "Syllabus draft updated." : "Syllabus draft created.");
      await refresh();
      if (data.syllabus?.id) await openSyllabus(data.syllabus.id);
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to save the syllabus."));
    } finally {
      setSaving(false);
    }
  };

  const createVersion = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/admin/syllabuses/${selected.id}/versions`);
      toast.success(`Draft version ${data.syllabus.version} created.`);
      await refresh();
      await openSyllabus(data.syllabus.id);
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to create a new version."));
    } finally {
      setSaving(false);
    }
  };

  const runStatusAction = async () => {
    if (!confirmAction) return;
    const { type, syllabus } = confirmAction;
    if (type === "archive-node") {
      const { node } = confirmAction;
      setConfirmAction(null);
      await commitNodeStatus(node, "archived");
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/admin/syllabuses/${syllabus.id}/${type}`);
      toast.success(type === "publish" ? "Syllabus published." : "Syllabus archived.");
      setConfirmAction(null);
      await refresh();
      if (selected?.id === syllabus.id) await openSyllabus(syllabus.id);
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to update syllabus status."));
    } finally {
      setSaving(false);
    }
  };

  const saveEntity = async (payload) => {
    if (!selected || !entityForm) return;
    const { kind, node, parent } = entityForm;
    const nodeId = node?.id;
    const paths = {
      unit: nodeId ? `/admin/syllabuses/${selected.id}/units/${nodeId}` : `/admin/syllabuses/${selected.id}/units`,
        chapter: nodeId ? `/admin/syllabuses/${selected.id}/chapters/${nodeId}` : `/admin/syllabuses/${selected.id}/units/${parent.id}/chapters`,
      topic: nodeId ? `/admin/syllabuses/${selected.id}/topics/${nodeId}` : `/admin/syllabuses/${selected.id}/chapters/${parent.id}/topics`,
      subtopic: nodeId ? `/admin/syllabuses/${selected.id}/subtopics/${nodeId}` : `/admin/syllabuses/${selected.id}/topics/${parent.id}/subtopics`,
    };
    setSaving(true);
    try {
      if (nodeId) await api.put(paths[kind], payload);
      else await api.post(paths[kind], payload);
      setEntityForm(null);
      toast.success(`${kind[0].toUpperCase() + kind.slice(1)} ${nodeId ? "updated" : "added"}.`);
      await openSyllabus(selected.id);
      await refresh();
    } catch (requestError) {
      toast.error(errText(requestError, `Unable to save ${kind}.`));
    } finally {
      setSaving(false);
    }
  };

  const updateNodeStatus = async (node, status) => {
    if (!selected) return;
    if (status === "archived") {
      setConfirmAction({ type: "archive-node", node });
      return;
    }
    await commitNodeStatus(node, status);
  };

  const commitNodeStatus = async (node, status) => {
    if (!selected) return;
    const plural = node.parent_topic_id ? "subtopics" : node.subtopics ? "topics" : node.topics ? "chapters" : "units";
    setSaving(true);
    try {
      await api.patch(`/admin/syllabuses/${selected.id}/${plural}/${node.id}/status`, { status });
      toast.success(status === "archived" ? "Item archived." : "Item restored.");
      await openSyllabus(selected.id);
      await refresh();
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to update this item."));
    } finally {
      setSaving(false);
    }
  };

  const reorder = async (parent, childType, ids) => {
    if (!selected) return;
    const path = childType === "units"
      ? `/admin/syllabuses/${selected.id}/units/reorder`
      : childType === "chapters"
        ? `/admin/syllabuses/${selected.id}/units/${parent}/chapters/reorder`
        : childType === "topics"
          ? `/admin/syllabuses/${selected.id}/chapters/${parent}/topics/reorder`
          : `/admin/syllabuses/${selected.id}/topics/${parent}/subtopics/reorder`;
    setSaving(true);
    try {
      await api.put(path, { ids });
      await openSyllabus(selected.id);
      await refresh();
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to reorder syllabus items."));
    } finally {
      setSaving(false);
    }
  };

  const addNode = (kind, parent = null) => {
    const siblings = kind === "unit" ? (selected?.units || [])
      : kind === "chapter" ? (parent?.chapters || [])
        : kind === "topic" ? (parent?.topics || [])
          : (parent?.subtopics || []);
    const initial = {
      ...entityDefaults[kind],
      display_order: siblings.length,
      ...((kind === "unit" || kind === "chapter")
        ? { number: Math.max(0, ...siblings.map((row) => row.number || 0)) + 1 }
        : {}),
    };
    setEntityForm({ kind, node: null, parent, initial });
  };

  const initializedFilters = useRef(false);
  useEffect(() => {
    if (initializedFilters.current) loadRows(filters);
    else initializedFilters.current = true;
  }, [filters, loadRows]);

  if (loading) return <Spinner label="Loading syllabus management" />;
  const isDraft = selected?.status === "draft";
  const metrics = selected || {};

  return <div>
    <PageHeader eyebrow="Academic management" title="Syllabus management"
      subtitle="Build and version subject-offering syllabuses. Structural completion reflects configured content, not teaching progress."
      actions={<Button onClick={() => { setEditing(null); setFormOpen(true); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus />Create syllabus</Button>} />

    {error && <div role="alert" className="mb-5 rounded-xl border border-[#b23a52]/30 bg-[#fbe6ea] px-4 py-3 text-sm text-[#9a3146]">{error}</div>}

    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <SummaryCard label="Total subject offerings" value={summary.total_subject_offerings} icon={BookOpen} />
      <SummaryCard label="Syllabuses created" value={summary.syllabuses_created} icon={FileText} />
      <SummaryCard label="Subjects without syllabuses" value={summary.subjects_without_syllabuses} icon={Clock3} />
      <SummaryCard label="Published syllabuses" value={summary.published_syllabuses} icon={Check} />
      <SummaryCard label="Total units" value={summary.total_units} icon={BookOpen} />
      <SummaryCard label="Total topics" value={summary.total_topics} icon={FileText} />
    </div>

    <section className="mb-5 rounded-2xl border border-[#D6E1EE] bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <select aria-label="Filter by programme" value={filters.programme_id} onChange={(event) => setFilter("programme_id", event.target.value)} className={selectClass}>
          <option value="">All programmes</option>{meta.programmes.map((row) => <option key={row.id} value={row.id}>{row.short_name || row.name}</option>)}
        </select>
        <select aria-label="Filter by academic year" value={filters.academic_year_id} onChange={(event) => setFilter("academic_year_id", event.target.value)} className={selectClass}>
          <option value="">All academic years</option>{academicYears.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
        <select aria-label="Filter by batch" value={filters.batch_id} onChange={(event) => setFilter("batch_id", event.target.value)} className={selectClass}>
          <option value="">All batches</option>{batches.map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}
        </select>
        <select aria-label="Filter by semester" value={filters.semester_id} onChange={(event) => setFilter("semester_id", event.target.value)} className={selectClass}>
          <option value="">All semesters</option>{semesters.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
        <select aria-label="Filter by subject" value={filters.subject_id} onChange={(event) => setFilter("subject_id", event.target.value)} className={selectClass}>
          <option value="">All subjects</option>{subjects.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}
        </select>
        <select aria-label="Filter by syllabus status" value={filters.status_filter} onChange={(event) => setFilters({ ...filters, status_filter: event.target.value })} className={selectClass}>
          <option value="">All syllabus statuses</option><option value="missing">Not created</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
        </select>
      </div>
      <div className="mt-3 flex justify-end"><Button variant="ghost" size="sm" onClick={() => { setFilters(blankFilters); refresh(blankFilters); }}>Clear filters</Button></div>
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white">
      <div className="flex items-center justify-between border-b border-[#D6E1EE] px-5 py-4">
        <h2 className="font-semibold text-[#102F59]">Subject offerings</h2>
        <span className="text-xs text-[#4778AD]">{rows.length} offerings</span>
      </div>
      {!rows.length ? <div className="p-5"><EmptyState icon={BookOpen} title="No subject offerings found" description="Adjust the filters or add subject allocations in Subject & Credit Management." /></div> : <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-[#F4F8FC]"><TableRow>
            <TableHead className="px-4">Subject offering</TableHead><TableHead>Batch / semester</TableHead>
            <TableHead>Structure</TableHead><TableHead>Teaching hours</TableHead>
            <TableHead>Configured</TableHead><TableHead>Status</TableHead><TableHead>Updated</TableHead><TableHead className="pr-4 text-right">Actions</TableHead>
          </TableRow></TableHeader>
          <TableBody>{rows.map((row) => <TableRow key={row.allocation_id}>
            <TableCell className="px-4"><div className="font-semibold text-[#102F59]">{row.subject?.code} · {row.subject?.name}</div>
              <div className="mt-0.5 text-xs text-[#4778AD]">{row.programme?.short_name || row.programme?.name} · {row.academic_year?.name}</div></TableCell>
            <TableCell className="text-sm text-[#172B45]">{row.batch?.code || row.batch?.name}<div className="text-xs text-[#4778AD]">{row.semester?.name}</div></TableCell>
            <TableCell className="text-sm text-[#172B45]">{row.total_units} units · {row.total_chapters} chapters · {row.total_topics} topics</TableCell>
            <TableCell className="text-sm text-[#172B45]">{row.estimated_teaching_hours}</TableCell>
            <TableCell className="min-w-32"><div className="mb-1 text-xs text-[#4778AD]">{row.structural_completion_percentage}%</div><Progress value={row.structural_completion_percentage} className="h-1.5 bg-[#DCE7F4] [&>div]:bg-[#4778AD]" /></TableCell>
            <TableCell><StatusBadge tone={statusTone[row.status]}>{statusLabel[row.status] || row.status}</StatusBadge>{row.status === "draft" && row.version && <div className="mt-1 text-xs text-[#4778AD]">v{row.version}</div>}</TableCell>
            <TableCell className="text-sm text-[#4778AD]">{formatDate(row.updated_at)}</TableCell>
            <TableCell className="pr-4"><div className="flex justify-end gap-1">
              {row.id ? <Button variant="ghost" size="sm" onClick={() => openSyllabus(row.id)}><Eye />Manage</Button>
                : <Button variant="ghost" size="sm" onClick={() => { setEditing({ allocation_id: row.allocation_id, allocation: row.allocation, subject: row.subject, academic_year: row.academic_year }); setFormOpen(true); }}><Plus />Create</Button>}
              {row.id && row.status === "draft" && <Button variant="ghost" size="sm" onClick={() => { setEditing(row); setFormOpen(true); }}><Pencil />Edit</Button>}
            </div></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>}
    </section>

    <Dialog open={formOpen} onOpenChange={(open) => { if (!open) { setFormOpen(false); setEditing(null); } }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{editing?.id ? "Edit syllabus draft" : "Create syllabus"}</DialogTitle><DialogDescription>Use existing academic records and subject allocations. This creates a draft version.</DialogDescription></DialogHeader>
        <SyllabusForm key={editing?.id || editing?.allocation_id || "new"} initial={editing} meta={meta} busy={saving} onSave={saveSyllabus} onCancel={() => { setFormOpen(false); setEditing(null); }} />
      </DialogContent>
    </Dialog>

    <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
      <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#102F59]">{selected?.subject?.code} · {selected?.subject?.name}</DialogTitle>
          <DialogDescription>{selected?.title} · Version {selected?.version} · {statusLabel[selected?.status]}</DialogDescription>
        </DialogHeader>
        {selected && <div className="space-y-5">
          <div className="grid gap-3 rounded-xl bg-[#F4F8FC] p-4 sm:grid-cols-2 xl:grid-cols-4">
            <div><p className="text-xs uppercase tracking-wide text-[#4778AD]">Batch / semester</p><p className="mt-1 text-sm font-medium text-[#102F59]">{selected.batch?.code} · {selected.semester?.name}</p></div>
            <div><p className="text-xs uppercase tracking-wide text-[#4778AD]">Effective year / date</p><p className="mt-1 text-sm font-medium text-[#102F59]">{meta.academic_years.find((row) => row.id === selected.effective_academic_year_id)?.name || "—"} · {formatDate(selected.effective_date)}</p></div>
            <div><p className="text-xs uppercase tracking-wide text-[#4778AD]">Created by / date</p><p className="mt-1 text-sm font-medium text-[#102F59]">{selected.created_by_name || selected.created_by} · {formatDate(selected.created_at)}</p></div>
            <div><p className="text-xs uppercase tracking-wide text-[#4778AD]">Last updated</p><p className="mt-1 text-sm font-medium text-[#102F59]">{formatDate(selected.updated_at)}</p></div>
          </div>
          {selected.description && <p className="text-sm leading-6 text-[#4778AD]">{selected.description}</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-xl border border-[#D6E1EE] p-3"><p className="text-xs text-[#4778AD]">Units</p><p className="text-xl font-semibold text-[#102F59]">{metrics.total_units}</p></div>
            <div className="rounded-xl border border-[#D6E1EE] p-3"><p className="text-xs text-[#4778AD]">Chapters</p><p className="text-xl font-semibold text-[#102F59]">{metrics.total_chapters}</p></div>
            <div className="rounded-xl border border-[#D6E1EE] p-3"><p className="text-xs text-[#4778AD]">Topics / subtopics</p><p className="text-xl font-semibold text-[#102F59]">{metrics.total_topics} / {metrics.total_subtopics}</p></div>
            <div className="rounded-xl border border-[#D6E1EE] p-3"><p className="text-xs text-[#4778AD]">Estimated hours</p><p className="text-xl font-semibold text-[#102F59]">{metrics.estimated_teaching_hours}</p></div>
            <div className="rounded-xl border border-[#D6E1EE] p-3"><p className="text-xs text-[#4778AD]">Structure configured</p><p className="text-xl font-semibold text-[#102F59]">{metrics.structural_completion_percentage}%</p></div>
          </div>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="font-semibold text-[#102F59]">Syllabus structure</h3><p className="text-xs text-[#4778AD]">This measures configured content only; it is not teaching coverage.</p></div>
            </div>
            {isDraft ? <SyllabusTree syllabus={selected} busy={saving}
              onEditNode={(kind, node) => setEntityForm({ kind, node, parent: null })}
              onAddNode={addNode}
              onNodeStatus={updateNodeStatus} onReorder={reorder} />
              : <div className="rounded-xl border border-dashed border-[#D6E1EE] p-6 text-center text-sm text-[#4778AD]">
                {selected.status === "archived" ? "This version is archived and read-only." : "Published versions are read-only. Create a new version to make changes."}
              </div>}
          </section>

          <section className="rounded-xl border border-[#D6E1EE]">
            <div className="flex items-center gap-2 border-b border-[#D6E1EE] px-4 py-3 font-semibold text-[#102F59]"><History className="h-4 w-4" />Version history</div>
            <div className="divide-y divide-[#D6E1EE]">{versions.map((version) => <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="font-medium text-[#102F59]">Version {version.version} · {version.title}</span>
              <span className="flex items-center gap-2"><StatusBadge tone={statusTone[version.status]}>{statusLabel[version.status]}</StatusBadge><span className="text-xs text-[#4778AD]">{formatDate(version.updated_at)}</span>
                {version.published_at && <span className="text-xs text-[#4778AD]">Published {formatDate(version.published_at)}</span>}
                {version.id !== selected.id && <Button size="sm" variant="ghost" onClick={() => openSyllabus(version.id)}><Eye />View</Button>}
              </span>
            </div>)}</div>
          </section>
          <DialogFooter className="flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {isDraft && <Button variant="outline" onClick={() => { setEditing(selected); setFormOpen(true); }}><Pencil />Edit details</Button>}
              {selected.status !== "draft" && <Button variant="outline" disabled={saving} onClick={createVersion}><Plus />Create new version</Button>}
              {selected.status !== "archived" && <Button variant="outline" disabled={saving} onClick={() => setConfirmAction({ type: "archive", syllabus: selected })}><Archive />Archive</Button>}
            </div>
            <div className="flex gap-2">
              {isDraft && <Button disabled={saving || !selected.total_units} onClick={() => setConfirmAction({ type: "publish", syllabus: selected })} className="bg-[#102F59] hover:bg-[#0d2544]"><Send />Publish version</Button>}
              <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
            </div>
          </DialogFooter>
        </div>}
      </DialogContent>
    </Dialog>

    <Dialog open={!!entityForm} onOpenChange={(open) => !open && setEntityForm(null)}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>{entityForm?.node ? `Edit ${entityForm.kind}` : `Add ${entityForm?.kind}`}</DialogTitle><DialogDescription>Changes are saved to this draft version only.</DialogDescription></DialogHeader>
        {entityForm && <EntityForm key={`${entityForm.kind}-${entityForm.node?.id || "new"}`} kind={entityForm.kind} initial={entityForm.node || entityForm.initial}
          busy={saving} onSave={saveEntity} onCancel={() => setEntityForm(null)} />}
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!confirmAction} onOpenChange={(open) => !open && setConfirmAction(null)}>
      <AlertDialogContent><AlertDialogHeader>
        <AlertDialogTitle>{confirmAction?.type === "publish" ? "Publish this syllabus version?" : confirmAction?.type === "archive-node" ? "Archive this structure item?" : "Archive this syllabus version?"}</AlertDialogTitle>
        <AlertDialogDescription>{confirmAction?.type === "publish"
          ? "Publishing makes this version immutable. Future changes require creating a new version."
          : confirmAction?.type === "archive-node"
            ? "This item and its existing children will be preserved. You can restore it later."
            : "This version will be preserved in history and removed from the active syllabus listing."}</AlertDialogDescription>
      </AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction disabled={saving} onClick={runStatusAction} className={["archive", "archive-node"].includes(confirmAction?.type) ? "bg-[#b23a52] hover:bg-[#9a3146]" : "bg-[#102F59] hover:bg-[#0d2544]"}>
          {saving && <Loader2 className="animate-spin" />}Confirm {confirmAction?.type}
        </AlertDialogAction>
      </AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </div>;
}

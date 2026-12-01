import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen, CalendarDays, CheckCircle2, Clock3, Eye, FilterX, Plus, Search,
  Users, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageHeader, StatCard } from "@/components/common/DashboardBits";
import { EmptyState, Spinner } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const EMPTY_FILTERS = {
  programme_id: "", academic_year_id: "", batch_id: "", semester_id: "",
  subject_id: "", faculty_id: "", status_filter: "", date_from: "", date_to: "",
};
const selectClass = "h-10 w-full rounded-xl border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const inputClass = "h-10 rounded-xl border-[#D6E1EE] focus-visible:ring-[#4778AD]";
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-IN", {
  day: "2-digit", month: "short", year: "numeric",
}).format(new Date(`${value}T00:00:00`)) : "—";
const localDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const statusTone = { scheduled: "info", completed: "success", cancelled: "muted" };

function ScheduleDialog({ open, onOpenChange, meta, lecture, busy, onSave }) {
  const [form, setForm] = useState(null);
  const [selection, setSelection] = useState({ programme_id: "", academic_year_id: "", batch_id: "", semester_id: "", allocation_id: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const initial = lecture || {};
    setError("");
    setForm({
      assignment_id: initial.assignment_id || "",
      scheduled_date: initial.scheduled_date || localDate(tomorrow),
      start_time: initial.start_time || "09:00",
      end_time: initial.end_time || "10:00",
      delivery_mode: initial.delivery_mode || "in_person",
      venue: initial.venue || "",
      meeting_url: initial.meeting_url || "",
      title: initial.title || "",
      description: initial.description || "",
    });
    setSelection({
      programme_id: initial.programme_id || "",
      academic_year_id: initial.academic_year_id || "",
      batch_id: initial.batch_id || "",
      semester_id: initial.semester_id || "",
      allocation_id: initial.allocation_id || "",
    });
  }, [open, lecture]);

  const years = (meta?.allocations || []).filter((row) => !selection.programme_id || row.programme_id === selection.programme_id);
  const batches = years.filter((row) => !selection.academic_year_id || row.academic_year_id === selection.academic_year_id);
  const semesters = batches.filter((row) => !selection.batch_id || row.batch_id === selection.batch_id);
  const offerings = semesters.filter((row) => !selection.semester_id || row.semester_id === selection.semester_id);
  const assignments = (meta?.assignments || []).filter((row) => row.allocation_id === selection.allocation_id);
  const programmes = [...new Map((meta?.allocations || []).map((row) => [row.programme_id, row])).values()];
  const academicYears = [...new Map(years.map((row) => [row.academic_year_id, row])).values()];
  const availableBatches = [...new Map(batches.map((row) => [row.batch_id, row])).values()];
  const availableSemesters = [...new Map(semesters.map((row) => [row.semester_id, row])).values()];

  const selectContext = (key, value) => {
    const clear = {
      programme_id: ["academic_year_id", "batch_id", "semester_id", "allocation_id"],
      academic_year_id: ["batch_id", "semester_id", "allocation_id"],
      batch_id: ["semester_id", "allocation_id"],
      semester_id: ["allocation_id"],
    };
    setSelection((current) => {
      const next = { ...current, [key]: value };
      (clear[key] || []).forEach((field) => { next[field] = ""; });
      return next;
    });
    setForm((current) => ({ ...current, assignment_id: "" }));
  };

  const submit = (event) => {
    event.preventDefault();
    if (!form) return;
    if (!selection.allocation_id) return setError("Select an active subject allocation.");
    if (!form.assignment_id) return setError("Select a faculty assignment for this offering.");
    if (form.end_time <= form.start_time) return setError("End time must be later than start time.");
    if (form.delivery_mode === "in_person" && !form.venue.trim()) return setError("Enter the lecture venue.");
    if (form.delivery_mode === "online" && !/^https:\/\/\S+$/i.test(form.meeting_url.trim())) return setError("Enter a valid HTTPS meeting URL.");
    setError("");
    onSave({
      allocation_id: selection.allocation_id,
      assignment_id: form.assignment_id,
      scheduled_date: form.scheduled_date,
      start_time: form.start_time,
      end_time: form.end_time,
      delivery_mode: form.delivery_mode,
      venue: form.venue,
      meeting_url: form.meeting_url,
      title: form.title,
      description: form.description,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#102F59]">{lecture ? "Edit or reschedule lecture" : "Schedule a lecture"}</DialogTitle>
          <DialogDescription>Only active faculty assignments for a valid subject offering can be scheduled. Conflicts are rechecked when you save.</DialogDescription>
        </DialogHeader>
        {form && <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Programme</Label><select aria-label="Programme" disabled={!!lecture} value={selection.programme_id} onChange={(event) => selectContext("programme_id", event.target.value)} className={selectClass}><option value="">Select programme</option>{programmes.map((row) => <option key={row.programme_id} value={row.programme_id}>{row.programme_name}</option>)}</select></div>
            <div><Label>Academic year</Label><select aria-label="Academic year" disabled={!!lecture || !selection.programme_id} value={selection.academic_year_id} onChange={(event) => selectContext("academic_year_id", event.target.value)} className={selectClass}><option value="">Select academic year</option>{academicYears.map((row) => <option key={row.academic_year_id} value={row.academic_year_id}>{row.academic_year_name}</option>)}</select></div>
            <div><Label>Batch</Label><select aria-label="Batch" disabled={!!lecture || !selection.academic_year_id} value={selection.batch_id} onChange={(event) => selectContext("batch_id", event.target.value)} className={selectClass}><option value="">Select batch</option>{availableBatches.map((row) => <option key={row.batch_id} value={row.batch_id}>{row.batch_name}</option>)}</select></div>
            <div><Label>Semester</Label><select aria-label="Semester" disabled={!!lecture || !selection.batch_id} value={selection.semester_id} onChange={(event) => selectContext("semester_id", event.target.value)} className={selectClass}><option value="">Select semester</option>{availableSemesters.map((row) => <option key={row.semester_id} value={row.semester_id}>Semester {row.semester_number}</option>)}</select></div>
            <div><Label>Subject allocation</Label><select aria-label="Subject allocation" disabled={!!lecture || !selection.semester_id} value={selection.allocation_id} onChange={(event) => { selectContext("allocation_id", event.target.value); setSelection((current) => ({ ...current, allocation_id: event.target.value })); }} className={selectClass}><option value="">Select subject</option>{offerings.map((row) => <option key={row.allocation_id} value={row.allocation_id}>{row.subject_code} — {row.subject_name}</option>)}</select></div>
            <div><Label>Faculty assignment</Label><select required value={form.assignment_id} onChange={(event) => setForm((current) => ({ ...current, assignment_id: event.target.value }))} className={selectClass}><option value="">Select assigned faculty</option>{assignments.map((row) => <option key={row.id} value={row.id}>{row.faculty_name}</option>)}</select></div>
            <div><Label htmlFor="lecture-date">Lecture date</Label><Input id="lecture-date" required type="date" min={localDate(new Date())} value={form.scheduled_date} onChange={(event) => setForm((current) => ({ ...current, scheduled_date: event.target.value }))} className={inputClass} /></div>
            <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="lecture-start">Start time</Label><Input id="lecture-start" required type="time" value={form.start_time} onChange={(event) => setForm((current) => ({ ...current, start_time: event.target.value }))} className={inputClass} /></div><div><Label htmlFor="lecture-end">End time</Label><Input id="lecture-end" required type="time" value={form.end_time} onChange={(event) => setForm((current) => ({ ...current, end_time: event.target.value }))} className={inputClass} /></div></div>
            <div><Label>Delivery mode</Label><select value={form.delivery_mode} onChange={(event) => setForm((current) => ({ ...current, delivery_mode: event.target.value }))} className={selectClass}><option value="in_person">In person</option><option value="online">Online</option></select></div>
            {form.delivery_mode === "in_person" ? <div><Label htmlFor="lecture-venue">Venue</Label><Input id="lecture-venue" value={form.venue} onChange={(event) => setForm((current) => ({ ...current, venue: event.target.value }))} className={inputClass} /></div> : <div><Label htmlFor="lecture-url">Meeting URL (HTTPS)</Label><Input id="lecture-url" type="url" value={form.meeting_url} onChange={(event) => setForm((current) => ({ ...current, meeting_url: event.target.value }))} className={inputClass} /></div>}
            <div className="sm:col-span-2"><Label htmlFor="lecture-title">Lecture title</Label><Input id="lecture-title" required value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className={inputClass} /></div>
            <div className="sm:col-span-2"><Label htmlFor="lecture-description">Description (optional)</Label><Textarea id="lecture-description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-[#fbe6ea] p-3 text-sm text-[#b23a52]">{error}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={busy} type="submit" className="bg-[#102F59] hover:bg-[#0d2544]">{lecture ? "Save changes" : "Check and schedule"}</Button></DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  );
}

function CompletionDialog({ lecture, busy, onClose, onComplete }) {
  const [form, setForm] = useState(null);
  const [syllabuses, setSyllabuses] = useState([]);
  const [loadingSyllabus, setLoadingSyllabus] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!lecture) return;
    setForm({
      actual_date: lecture.scheduled_date,
      actual_start_time: lecture.start_time,
      actual_end_time: lecture.end_time,
      delivered_by_faculty_id: lecture.faculty_id,
      delivery_mode: lecture.delivery_mode,
      venue: lecture.venue || "",
      meeting_url: lecture.meeting_url || "",
      syllabus_id: "",
      topic_ids: [],
      notes: "",
    });
    setError("");
    setLoadingSyllabus(true);
    api.get(`/lectures/${lecture.id}/syllabus-options`)
      .then(({ data }) => setSyllabuses(data.syllabuses || []))
      .catch((requestError) => setError(errText(requestError, "Unable to load published syllabus options.")))
      .finally(() => setLoadingSyllabus(false));
  }, [lecture]);

  const topics = syllabuses.find((row) => row.id === form?.syllabus_id)?.topics || [];
  const submit = (event) => {
    event.preventDefault();
    if (!form) return;
    if (form.actual_end_time <= form.actual_start_time) return setError("Actual end time must be later than actual start time.");
    if (form.syllabus_id && !form.topic_ids.length) return setError("Select at least one syllabus node or clear the syllabus selection.");
    setError("");
    onComplete({
      ...form,
      syllabus_id: form.syllabus_id || null,
      topic_ids: form.topic_ids,
    });
  };

  return <Dialog open={!!lecture} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle className="text-[#102F59]">Record lecture delivery</DialogTitle><DialogDescription>Actual delivery details are stored separately from the scheduled time. Schedule dates are not automatically marked complete.</DialogDescription></DialogHeader>
      {form && <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="actual-date">Actual date</Label><Input id="actual-date" required type="date" max={localDate(new Date())} value={form.actual_date} onChange={(event) => setForm((current) => ({ ...current, actual_date: event.target.value }))} className={inputClass} /></div>
          <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="actual-start">Actual start</Label><Input id="actual-start" required type="time" value={form.actual_start_time} onChange={(event) => setForm((current) => ({ ...current, actual_start_time: event.target.value }))} className={inputClass} /></div><div><Label htmlFor="actual-end">Actual end</Label><Input id="actual-end" required type="time" value={form.actual_end_time} onChange={(event) => setForm((current) => ({ ...current, actual_end_time: event.target.value }))} className={inputClass} /></div></div>
          <div><Label>Delivery mode</Label><select value={form.delivery_mode} onChange={(event) => setForm((current) => ({ ...current, delivery_mode: event.target.value }))} className={selectClass}><option value="in_person">In person</option><option value="online">Online</option></select></div>
          {form.delivery_mode === "in_person" ? <div><Label htmlFor="actual-venue">Actual venue</Label><Input id="actual-venue" value={form.venue} onChange={(event) => setForm((current) => ({ ...current, venue: event.target.value }))} className={inputClass} /></div> : <div><Label htmlFor="actual-url">Actual meeting URL</Label><Input id="actual-url" type="url" value={form.meeting_url} onChange={(event) => setForm((current) => ({ ...current, meeting_url: event.target.value }))} className={inputClass} /></div>}
          <div className="sm:col-span-2"><Label>Published syllabus version (optional)</Label><select disabled={loadingSyllabus} value={form.syllabus_id} onChange={(event) => setForm((current) => ({ ...current, syllabus_id: event.target.value, topic_ids: [] }))} className={selectClass}><option value="">No syllabus reference</option>{syllabuses.map((row) => <option key={row.id} value={row.id}>v{row.version} · {row.title}</option>)}</select></div>
          {!!form.syllabus_id && <div className="sm:col-span-2"><Label>Syllabus nodes covered</Label><select multiple aria-label="Syllabus nodes covered" size={Math.min(7, Math.max(3, topics.length))} value={form.topic_ids} onChange={(event) => setForm((current) => ({ ...current, topic_ids: [...event.target.selectedOptions].map((option) => option.value) }))} className={`${selectClass} h-auto py-2`}>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.path}</option>)}</select><p className="mt-1 text-xs text-[#4778AD]">Selection records references only; it does not mark syllabus content as taught.</p></div>}
          <div className="sm:col-span-2"><Label htmlFor="delivery-notes">Lecture notes / summary (optional)</Label><Textarea id="delivery-notes" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></div>
        </div>
        {error && <p role="alert" className="rounded-lg bg-[#fbe6ea] p-3 text-sm text-[#b23a52]">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || loadingSyllabus} type="submit" className="bg-[#102F59]">Save delivery record</Button></DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>;
}

function HistoryDialog({ lecture, onClose }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!lecture) return;
    let active = true;
    setResult(null);
    setError("");
    api.get(`/lectures/${lecture.id}/history`)
      .then(({ data }) => { if (active) setResult(data); })
      .catch((requestError) => { if (active) setError(errText(requestError, "Unable to load lecture history.")); });
    return () => { active = false; };
  }, [lecture]);
  return <Dialog open={!!lecture} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle className="text-[#102F59]">Lecture history</DialogTitle><DialogDescription>{lecture?.title} · {lecture?.subject_code}</DialogDescription></DialogHeader>
      {error ? <p role="alert" className="text-sm text-[#b23a52]">{error}</p> : !result ? <Spinner label="Loading lecture history" /> : <div className="space-y-4">
        <ol className="space-y-3">{(result.history || []).slice().reverse().map((entry, index) => <li key={`${entry.at}-${index}`} className="rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] p-3"><div className="font-medium capitalize text-[#102F59]">{entry.action}</div><div className="mt-1 text-xs text-[#4778AD]">{entry.at ? new Date(entry.at).toLocaleString() : "Time unavailable"} · Actor {entry.actor_id || "unknown"}</div><pre className="mt-2 whitespace-pre-wrap text-xs text-[#172B45]">{entry.before ? `Before: ${JSON.stringify(entry.before, null, 2)}\n` : ""}{entry.after ? `After: ${JSON.stringify(entry.after, null, 2)}` : ""}</pre></li>)}</ol>
        {result.delivery && <section className="rounded-xl border border-[#D6E1EE] p-4"><h3 className="font-semibold text-[#102F59]">Actual delivery</h3><p className="mt-2 text-sm">{formatDate(result.delivery.actual_date)} · {result.delivery.actual_start_time}–{result.delivery.actual_end_time} · {result.delivery.duration_minutes} minutes</p><p className="text-sm text-[#4778AD]">Delivered by {result.delivery.delivered_by_faculty_name}</p>{result.delivery.syllabus_refs?.flatMap((ref) => ref.topics || []).map((topic) => <p key={topic.id} className="mt-1 text-xs">{topic.path}</p>)}</section>}
      </div>}
      <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function viewRange(anchor, view) {
  const start = new Date(`${anchor}T00:00:00`);
  const end = new Date(start);
  if (view === "day") return { date_from: anchor, date_to: anchor };
  if (view === "week") {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
  } else {
    start.setDate(1);
    end.setMonth(end.getMonth() + 1, 0);
  }
  return { date_from: localDate(start), date_to: localDate(end) };
}

export default function LectureManagement({ initialTab = "overview" }) {
  const { activeRole } = useAuth();
  const isAdmin = activeRole === "super_admin";
  const isFaculty = activeRole === "faculty";
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [lectures, setLectures] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [dataError, setDataError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState(null);
  const [completing, setCompleting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [historyLecture, setHistoryLecture] = useState(null);
  const [calendarView, setCalendarView] = useState("week");
  const [calendarAnchor, setCalendarAnchor] = useState(localDate(new Date()));
  const [section, setSection] = useState(initialTab);

  useEffect(() => setSection(initialTab), [initialTab]);

  const loadMeta = useCallback(async () => {
    if (!isAdmin && !isFaculty) return;
    try {
      const { data } = await api.get("/lectures/meta");
      setMeta(data);
      setMetaError("");
    } catch (requestError) {
      setMeta(null);
      setMetaError(errText(requestError, "Unable to load lecture options."));
    }
  }, [isAdmin, isFaculty]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setDataError("");
    const params = {
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
      search: appliedSearch || undefined,
      page,
      page_size: 20,
    };
    if (section === "calendar") {
      const range = viewRange(calendarAnchor, calendarView);
      params.date_from = range.date_from;
      params.date_to = range.date_to;
    }
    try {
      const requests = [api.get("/lectures", { params })];
      if (isAdmin) requests.push(api.get("/lectures/coverage", { params }));
      const responses = await Promise.all(requests);
      setLectures(responses[0].data);
      setSummary(responses[1] ? {
        ...responses[1].data.summary,
        offering_coverage: responses[1].data.offering_coverage,
      } : null);
    } catch (requestError) {
      setLectures(null);
      setSummary(null);
      setDataError(errText(requestError, "Unable to load lecture schedules."));
    } finally {
      setLoading(false);
    }
  }, [filters, appliedSearch, page, section, calendarAnchor, calendarView, isAdmin]);

  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => { loadData(); }, [loadData]);

  const allocations = meta?.allocations || [];
  const filteredOptions = useMemo(() => {
    const rows = allocations.filter((row) =>
      (!filters.programme_id || row.programme_id === filters.programme_id) &&
      (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id) &&
      (!filters.batch_id || row.batch_id === filters.batch_id) &&
      (!filters.semester_id || row.semester_id === filters.semester_id) &&
      (!filters.subject_id || row.subject_id === filters.subject_id));
    return {
      programmes: [...new Map(allocations.map((row) => [row.programme_id, row])).values()],
      years: [...new Map(allocations.filter((row) => !filters.programme_id || row.programme_id === filters.programme_id).map((row) => [row.academic_year_id, row])).values()],
      batches: [...new Map(allocations.filter((row) => (!filters.programme_id || row.programme_id === filters.programme_id) && (!filters.academic_year_id || row.academic_year_id === filters.academic_year_id)).map((row) => [row.batch_id, row])).values()],
      semesters: [...new Map(allocations.filter((row) => !filters.batch_id || row.batch_id === filters.batch_id).map((row) => [row.semester_id, row])).values()],
      subjects: [...new Map(rows.map((row) => [row.subject_id, row])).values()],
    };
  }, [allocations, filters]);

  const setFilter = (key, value) => {
    setPage(1);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      const clear = {
        programme_id: ["academic_year_id", "batch_id", "semester_id", "subject_id"],
        academic_year_id: ["batch_id", "semester_id", "subject_id"],
        batch_id: ["semester_id", "subject_id"],
        semester_id: ["subject_id"],
      };
      (clear[key] || []).forEach((field) => { next[field] = ""; });
      return next;
    });
  };

  const save = async (payload) => {
    setBusy(true);
    try {
      if (!editing) {
        const { data: check } = await api.post("/lectures/conflicts", payload);
        if (!check.available) {
          toast.error(check.conflicts.map((item) => item.message).join(" "));
          return;
        }
      }
      if (editing) await api.put(`/lectures/${editing.id}`, payload);
      else await api.post("/lectures", payload);
      toast.success(editing ? "Lecture schedule updated." : "Lecture scheduled.");
      setDialog(false);
      setEditing(null);
      await loadData();
    } catch (requestError) {
      const details = requestError?.response?.data?.detail;
      const conflicts = details?.errors?.conflicts;
      toast.error(conflicts ? conflicts.map((item) => item.message).join(" ") : errText(requestError, "Unable to save the lecture schedule."));
    } finally {
      setBusy(false);
    }
  };

  const complete = async (payload) => {
    setBusy(true);
    try {
      await api.post(`/lectures/${completing.id}/complete`, payload);
      toast.success("Actual lecture delivery recorded.");
      setCompleting(null);
      await loadData();
    } catch (requestError) {
      toast.error(errText(requestError, "Unable to record lecture delivery."));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (lecture, action) => {
    try {
      await api.patch(`/lectures/${lecture.id}/${action}`);
      toast.success(action === "cancel" ? "Lecture cancelled." : "Lecture restored.");
      await loadData();
      return true;
    } catch (requestError) {
      toast.error(errText(requestError, `Unable to ${action} this lecture.`));
      return false;
    }
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    setCancelBusy(true);
    try {
      if (await changeStatus(cancelling, "cancel")) setCancelling(null);
    } finally {
      setCancelBusy(false);
    }
  };

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setSearch("");
    setAppliedSearch("");
    setPage(1);
  };

  const rows = lectures?.lectures || [];
  const filterError = metaError || dataError;
  const canEdit = isAdmin;
  const pageTitle = isAdmin ? "Lecture scheduling & history" : isFaculty ? "My lecture schedule" : "Lecture schedule";

  return <div>
    <PageHeader eyebrow="Academic delivery" title={pageTitle}
      subtitle="Manage schedules and record actual delivery separately. Published syllabus content remains unchanged."
      actions={canEdit && <Button disabled={!meta} onClick={() => { setEditing(null); setDialog(true); }} className="h-10 rounded-xl bg-[#102F59] hover:bg-[#0d2544]"><Plus className="mr-2 h-4 w-4" /> Schedule lecture</Button>} />

    {isAdmin && <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Today" value={summary?.today_scheduled ?? "—"} icon={CalendarDays} hint="Scheduled lectures" />
      <StatCard label="Upcoming" value={summary?.upcoming_scheduled ?? "—"} icon={Clock3} hint="After today" />
      <StatCard label="Completed" value={summary?.completed_lectures ?? "—"} icon={CheckCircle2} hint="Actual delivery records" />
      <StatCard label="Cancelled" value={summary?.cancelled_lectures ?? "—"} icon={XCircle} hint={`${summary?.rescheduled_lectures ?? "—"} rescheduled`} />
      <StatCard label="Faculty overlaps" value={summary?.faculty_conflict_count ?? "—"} icon={Users} hint="Overlapping scheduled records" />
      <StatCard label="Batch overlaps" value={summary?.batch_conflict_count ?? "—"} icon={Users} hint="Overlapping scheduled records" />
      <StatCard label="Unassigned offerings" value={summary?.offering_coverage?.summary?.unassigned_subject_allocations ?? "—"} icon={BookOpen} hint="Current faculty assignment coverage gaps" />
      <StatCard label="Actual teaching hours" value={summary?.actual_teaching_hours ?? "—"} icon={Clock3} hint="From recorded deliveries" />
      <StatCard label="All schedules" value={summary?.total_lectures ?? "—"} icon={BookOpen} hint="Filtered records" />
    </div>}

    {isAdmin && <div className="mb-4 flex flex-wrap gap-2">
      {[["overview", "Overview"], ["calendar", "Schedule calendar"], ["history", "Lecture history"], ["coverage", "Teaching coverage"]].map(([value, label]) =>
        <Button key={value} variant={section === value ? "default" : "outline"} onClick={() => { setSection(value); setPage(1); }} className={section === value ? "bg-[#102F59]" : "border-[#D6E1EE]"}>{label}</Button>)}
    </div>}
    {!isAdmin && <div className="mb-4 flex gap-2">
      {[["schedule", "Schedule"], ["history", "Lecture history"]].map(([value, label]) =>
        <Button key={value} variant={section === value ? "default" : "outline"} onClick={() => { setSection(value); setPage(1); }} className={section === value ? "bg-[#102F59]" : "border-[#D6E1EE]"}>{label}</Button>)}
    </div>}

    {isAdmin && <section className="mb-5 rounded-2xl border border-[#D6E1EE] bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div><Label htmlFor="lecture-filter-programme">Programme</Label><select id="lecture-filter-programme" value={filters.programme_id} onChange={(event) => setFilter("programme_id", event.target.value)} className={selectClass}><option value="">All programmes</option>{filteredOptions.programmes.map((row) => <option key={row.programme_id} value={row.programme_id}>{row.programme_name}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-year">Academic year</Label><select id="lecture-filter-year" value={filters.academic_year_id} onChange={(event) => setFilter("academic_year_id", event.target.value)} className={selectClass}><option value="">All years</option>{filteredOptions.years.map((row) => <option key={row.academic_year_id} value={row.academic_year_id}>{row.academic_year_name}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-batch">Batch</Label><select id="lecture-filter-batch" value={filters.batch_id} onChange={(event) => setFilter("batch_id", event.target.value)} className={selectClass}><option value="">All batches</option>{filteredOptions.batches.map((row) => <option key={row.batch_id} value={row.batch_id}>{row.batch_name}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-semester">Semester</Label><select id="lecture-filter-semester" value={filters.semester_id} onChange={(event) => setFilter("semester_id", event.target.value)} className={selectClass}><option value="">All semesters</option>{filteredOptions.semesters.map((row) => <option key={row.semester_id} value={row.semester_id}>Semester {row.semester_number}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-subject">Subject</Label><select id="lecture-filter-subject" value={filters.subject_id} onChange={(event) => setFilter("subject_id", event.target.value)} className={selectClass}><option value="">All subjects</option>{filteredOptions.subjects.map((row) => <option key={row.subject_id} value={row.subject_id}>{row.subject_code} · {row.subject_name}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-faculty">Faculty</Label><select id="lecture-filter-faculty" value={filters.faculty_id} onChange={(event) => setFilter("faculty_id", event.target.value)} className={selectClass}><option value="">All faculty</option>{[...new Map((meta?.assignments || []).map((row) => [row.faculty_id, row])).values()].map((row) => <option key={row.faculty_id} value={row.faculty_id}>{row.faculty_name}</option>)}</select></div>
        <div><Label htmlFor="lecture-filter-status">Status</Label><select id="lecture-filter-status" value={filters.status_filter} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, status_filter: event.target.value })); }} className={selectClass}><option value="">All statuses</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>
        <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="lecture-date-from">From</Label><Input id="lecture-date-from" type="date" value={filters.date_from} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, date_from: event.target.value })); }} className={inputClass} /></div><div><Label htmlFor="lecture-date-to">To</Label><Input id="lecture-date-to" type="date" value={filters.date_to} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, date_to: event.target.value })); }} className={inputClass} /></div></div>
        <div className="flex items-end"><Button variant="outline" onClick={clearFilters} className="h-10 w-full border-[#D6E1EE]"><FilterX className="mr-2 h-4 w-4" /> Clear filters</Button></div>
      </div>
    </section>}

    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <form onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedSearch(search); }} className="flex gap-2">
        <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-[#4778AD]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search lectures, subjects, faculty" className={`${inputClass} w-64 pl-9`} /></div>
        <Button type="submit" className="bg-[#4778AD]">Search</Button>
      </form>
      {section === "calendar" && <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Calendar view" value={calendarView} onChange={(event) => setCalendarView(event.target.value)} className={`${selectClass} w-28`}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select>
        <Input aria-label="Calendar date" type="date" value={calendarAnchor} onChange={(event) => setCalendarAnchor(event.target.value)} className={`${inputClass} w-40`} />
        <Button variant="outline" onClick={() => { const date = new Date(`${calendarAnchor}T00:00:00`); date.setDate(date.getDate() - (calendarView === "day" ? 1 : calendarView === "week" ? 7 : 30)); setCalendarAnchor(localDate(date)); }}>Previous</Button>
        <Button variant="outline" onClick={() => { const date = new Date(`${calendarAnchor}T00:00:00`); date.setDate(date.getDate() + (calendarView === "day" ? 1 : calendarView === "week" ? 7 : 30)); setCalendarAnchor(localDate(date)); }}>Next</Button>
      </div>}
    </div>

    {(filterError || dataError) && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#f1c4cd] bg-[#fbe6ea] p-3 text-sm text-[#b23a52]"><span>{filterError || dataError}</span><Button variant="outline" size="sm" onClick={() => { loadMeta(); loadData(); }}>Retry</Button></div>}

    {section === "coverage" && isAdmin && summary && <div className="mb-5 grid gap-4 lg:grid-cols-3">
      <section className="rounded-2xl border border-[#D6E1EE] bg-white p-4 lg:col-span-3">
        <h2 className="mb-3 font-semibold text-[#102F59]">Current teaching coverage gaps</h2>
        {(summary.offering_coverage?.allocations || []).filter((row) => !row.covered).length
          ? (summary.offering_coverage.allocations.filter((row) => !row.covered).map((row) => <div key={row.id} className="flex flex-wrap justify-between gap-2 border-t border-[#D6E1EE] py-2 text-sm"><span>{row.subject_code} · {row.subject_name}</span><span className="text-[#4778AD]">{row.batch_name} · Semester {row.semester_number}</span></div>))
          : <p className="text-sm text-[#4778AD]">All active subject offerings are currently covered by faculty assignments.</p>}
      </section>
      {[["Subject-wise delivery", summary.subject_delivery], ["Faculty-wise delivery", summary.faculty_delivery], ["Batch-wise delivery", summary.batch_delivery]].map(([label, items]) => <section key={label} className="rounded-2xl border border-[#D6E1EE] bg-white p-4"><h2 className="mb-3 font-semibold text-[#102F59]">{label}</h2>{items.length ? items.map((item) => <div key={item.id} className="flex justify-between gap-3 border-t border-[#D6E1EE] py-2 text-sm"><span>{item.name}</span><span className="text-right text-[#4778AD]">{item.completed_lectures} · {Math.round(item.actual_minutes / 60 * 100) / 100}h</span></div>) : <p className="text-sm text-[#4778AD]">No recorded deliveries for these filters.</p>}</section>)}
    </div>}

    {loading ? <Spinner label="Loading lecture schedules" /> : !lectures ? <EmptyState title="Lecture data is unavailable" description={dataError || "Required lecture data could not be loaded."} action={<Button variant="outline" onClick={loadData}>Retry</Button>} /> : rows.length === 0 ? <EmptyState icon={CalendarDays} title="No lectures found" description="No schedules match the selected filters." action={canEdit && <Button disabled={!meta} onClick={() => setDialog(true)} className="bg-[#102F59]"><Plus className="mr-2 h-4 w-4" /> Schedule lecture</Button>} /> : <div className="overflow-x-auto rounded-2xl border border-[#D6E1EE] bg-white">
      <Table>
        <TableHeader className="bg-[#F4F8FC]"><TableRow><TableHead className="px-4">Date / time</TableHead><TableHead>Lecture</TableHead><TableHead>Offering</TableHead><TableHead>Faculty</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((row) => <TableRow key={row.id}>
          <TableCell className="px-4"><div>{formatDate(row.scheduled_date)}</div><div className="text-xs text-[#4778AD]">{row.start_time}–{row.end_time} · {row.duration_minutes}m</div></TableCell>
          <TableCell><div className="font-medium text-[#102F59]">{row.title}</div><div className="text-xs text-[#4778AD]">{row.delivery_mode === "online" ? "Online" : row.venue}</div></TableCell>
          <TableCell><div>{row.subject_code} · {row.subject_name}</div><div className="text-xs text-[#4778AD]">{row.batch_name} · Sem {row.semester_number}</div></TableCell>
          <TableCell>{row.faculty_name}</TableCell>
          <TableCell><StatusBadge tone={statusTone[row.status] || "muted"}>{row.status}</StatusBadge></TableCell>
          <TableCell><div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" aria-label="View lecture history" onClick={() => setHistoryLecture(row)}><Eye className="h-4 w-4" /></Button>
            {row.status === "scheduled" && (canEdit || (isFaculty && row.faculty_id)) && <Button variant="ghost" size="sm" onClick={() => setCompleting(row)}>Record delivery</Button>}
            {canEdit && row.status === "scheduled" && <><Button variant="ghost" size="sm" onClick={() => { setEditing(row); setDialog(true); }}>Edit / reschedule</Button><Button variant="ghost" size="sm" className="text-[#b23a52]" onClick={() => setCancelling(row)}>Cancel</Button></>}
            {canEdit && row.status === "cancelled" && <Button variant="ghost" size="sm" onClick={() => changeStatus(row, "restore")}>Restore</Button>}
          </div></TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </div>}

    {lectures?.pagination?.pages > 1 && <div className="mt-4 flex items-center justify-between"><p className="text-sm text-[#4778AD]">Page {lectures.pagination.page} of {lectures.pagination.pages} · {lectures.pagination.total} lectures</p><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="outline" disabled={page >= lectures.pagination.pages} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>}

    <ScheduleDialog open={dialog} onOpenChange={(open) => { setDialog(open); if (!open) setEditing(null); }} meta={meta} lecture={editing} busy={busy} onSave={save} />
    <CompletionDialog lecture={completing} busy={busy} onClose={() => setCompleting(null)} onComplete={complete} />
    <HistoryDialog lecture={historyLecture} onClose={() => setHistoryLecture(null)} />
    <Dialog open={!!cancelling} onOpenChange={(open) => !open && !cancelBusy && setCancelling(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-[#102F59]">Cancel this lecture?</DialogTitle><DialogDescription>The scheduled record will be retained in history, but students will no longer see it in their schedule. A future cancelled lecture can be restored by an administrator.</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={cancelBusy} onClick={() => setCancelling(null)}>Keep lecture</Button><Button disabled={cancelBusy} onClick={confirmCancel} className="bg-[#b23a52] hover:bg-[#a02e45]">Cancel lecture</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

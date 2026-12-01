import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Archive, ArrowDownToLine, Check, ChevronLeft, ChevronRight, Clock3, Eye, FilePlus2,
  FileText, History, LoaderCircle, Pencil, Plus, RotateCcw, Send, ShieldCheck, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, StatCard } from "@/components/common/DashboardBits";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const PAGE_SIZE = 15;
const TABS = {
  super_admin: [
    { id: "all", label: "All papers" },
    { id: "review", label: "Review queue" },
    { id: "published", label: "Published" },
    { id: "archived", label: "Archived" },
  ],
  faculty: [
    { id: "all", label: "All papers" },
    { id: "mine", label: "My submissions" },
    { id: "published", label: "Published" },
  ],
  student: [{ id: "published", label: "Published papers" }],
};
const EMPTY_FILTERS = {
  programme_id: "", academic_year_id: "", batch_id: "", semester_id: "",
  subject_id: "", exam_type: "", status_filter: "",
};
const EMPTY_FORM = {
  title: "", description: "", allocation_id: "", exam_type: "", exam_date: "",
  maximum_marks: "", duration_minutes: "", instructions: "",
};
function valueFor(value, fallback = "—") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function titleCase(value = "") {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function academicLabel(row) {
  const context = row.academic_context || {};
  return [
    context.subject_name || row.subject_name || row.subject?.name,
    context.semester_name || row.semester_name || row.semester?.name,
    context.batch_name || row.batch_name || row.batch?.name,
    context.academic_year_name || row.academic_year_name || row.academic_year?.name,
  ].filter(Boolean).join(" · ") || "Academic offering unavailable";
}

function SelectField({ label, value, onChange, children, disabled = false, required = false }) {
  return (
    <label className="grid gap-1.5 text-sm text-[#4778AD]">
      <span className="font-medium text-[#102F59]">{label}</span>
      <select
        className="h-9 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#102F59] focus:outline-none focus:ring-2 focus:ring-[#4778AD]/30 disabled:opacity-60"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={required}
      >
        {children}
      </select>
    </label>
  );
}

function Field({ label, ...props }) {
  return (
    <label className="grid gap-1.5 text-sm text-[#4778AD]">
      <span className="font-medium text-[#102F59]">{label}</span>
      <Input {...props} />
    </label>
  );
}

function StatusPill({ status }) {
  const styles = {
    draft: "bg-slate-100 text-slate-700",
    submitted: "bg-amber-100 text-amber-800",
    under_review: "bg-amber-100 text-amber-800",
    approved: "bg-emerald-100 text-emerald-800",
    published: "bg-emerald-100 text-emerald-800",
    rejected: "bg-rose-100 text-rose-800",
    returned: "bg-orange-100 text-orange-800",
    archived: "bg-slate-200 text-slate-600",
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || "bg-[#DCE7F4] text-[#4778AD]"}`}>
      {titleCase(status || "unknown")}
    </span>
  );
}

function documentName(row) {
  return row.document?.file_name || row.file_name || "Question paper file";
}

function documentVersion(row) {
  return row.current_version?.version || row.version || 1;
}

export default function QuestionPaperManagement() {
  const { activeRole, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = TABS[activeRole] || [];
  const requestedTab = searchParams.get("tab") || tabs[0]?.id || "all";
  const tab = tabs.some((item) => item.id === requestedTab) ? requestedTab : tabs[0]?.id || "all";
  const [meta, setMeta] = useState(null);
  const [papers, setPapers] = useState([]);
  const [summary, setSummary] = useState({});
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [metaError, setMetaError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState(null);
  const [versions, setVersions] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [revisionFile, setRevisionFile] = useState(null);
  const [draftFile, setDraftFile] = useState(null);
  const [reviewAction, setReviewAction] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [busy, setBusy] = useState(false);

  const allocations = meta?.allocations || [];
  const subjects = useMemo(() => {
    const seen = new Set();
    return allocations.filter((allocation) => {
      if (filters.programme_id && allocation.programme_id !== filters.programme_id) return false;
      if (filters.academic_year_id && allocation.academic_year_id !== filters.academic_year_id) return false;
      if (filters.batch_id && allocation.batch_id !== filters.batch_id) return false;
      if (filters.semester_id && allocation.semester_id !== filters.semester_id) return false;
      const id = allocation.subject_id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [allocations, filters.programme_id, filters.academic_year_id, filters.batch_id, filters.semester_id]);
  const selectedAllocation = allocations.find((allocation) => allocation.id === form.allocation_id);

  useEffect(() => {
    let active = true;
    setLoadingMeta(true);
    api.get("/question-papers/meta")
      .then(({ data }) => { if (active) { setMeta(data); setMetaError(""); } })
      .catch((err) => { if (active) setMetaError(errText(err, "Unable to load question-paper permissions and academic offerings.")); })
      .finally(() => { if (active) setLoadingMeta(false); });
    return () => { active = false; };
  }, [activeRole]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      const params = Object.fromEntries(Object.entries({
        ...filters, search, page, page_size: PAGE_SIZE, tab,
      }).filter(([, value]) => value !== ""));
      try {
        const [listResponse, summaryResponse] = await Promise.all([
          api.get("/question-papers", { params }),
          api.get("/question-papers/summary"),
        ]);
        if (active) {
          setPapers(listResponse.data.question_papers || []);
          setPagination(listResponse.data.pagination || { page: 1, pages: 1, total: 0 });
          setSummary(summaryResponse.data.summary || {});
        }
      } catch (err) {
        if (active) setError(errText(err, "Unable to load question papers. Check the service and try again."));
      } finally {
        if (active) setLoading(false);
      }
    }, search ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeRole, filters, search, page, tab, refreshKey]);

  useEffect(() => {
    if (requestedTab !== tab) setSearchParams({ tab }, { replace: true });
  }, [requestedTab, tab, setSearchParams]);

  const setFilter = (key, value) => {
    setPage(1);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      if (key === "programme_id") {
        next.academic_year_id = "";
        next.batch_id = "";
        next.semester_id = "";
        next.subject_id = "";
      } else if (key === "academic_year_id") {
        next.batch_id = "";
        next.semester_id = "";
        next.subject_id = "";
      } else if (key === "batch_id") {
        next.semester_id = "";
        next.subject_id = "";
      } else if (key === "semester_id") next.subject_id = "";
      return next;
    });
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFile(null);
    setDialogOpen(true);
  };

  const openEdit = (paper) => {
    setEditing(paper);
    setForm({
      title: paper.title || "",
      description: paper.description || "",
      allocation_id: paper.allocation_id || "",
      exam_type: paper.exam_type || "",
      exam_date: paper.exam_date || "",
      maximum_marks: paper.maximum_marks ?? "",
      duration_minutes: paper.duration_minutes ?? "",
      instructions: paper.instructions || "",
    });
    setFile(null);
    setDialogOpen(true);
  };

  const loadDetail = async (paper) => {
    setSelected(paper);
    setVersions([]);
    setRevisionFile(null);
    setDraftFile(null);
    try {
      const [{ data: detailData }, { data: versionData }] = await Promise.all([
        api.get(`/question-papers/${paper.id}`),
        api.get(`/question-papers/${paper.id}/versions`),
      ]);
      const details = detailData.question_paper || detailData;
      setSelected({
        ...details,
        review_history: versionData.reviews || details.review_history || [],
      });
      setVersions(versionData.versions || versionData.question_paper_versions || []);
    } catch (err) {
      toast.error(errText(err, "Unable to load question-paper details and version history."));
    }
  };

  const refresh = () => setRefreshKey((key) => key + 1);

  const submitForm = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await api.put(`/question-papers/${editing.id}`, {
          ...form,
          exam_date: form.exam_date || null,
          duration_minutes: form.duration_minutes === "" ? null : Number(form.duration_minutes),
          maximum_marks: form.maximum_marks === "" ? null : Number(form.maximum_marks),
        });
      } else {
        if (!file) {
          toast.error("Choose a question-paper file to upload.");
          setBusy(false);
          return;
        }
        const body = new FormData();
        Object.entries(form).forEach(([key, value]) => {
          if (value !== "") body.append(key, value);
        });
        body.append("file", file);
        await api.post("/question-papers/upload", body);
      }
      setDialogOpen(false);
      toast.success(editing ? "Draft updated." : "Question paper saved as a draft.");
      refresh();
    } catch (err) {
      toast.error(errText(err, "Unable to save the question-paper draft."));
    } finally {
      setBusy(false);
    }
  };

  const submitForReview = async (paper) => {
    setBusy(true);
    try {
      await api.post(`/question-papers/${paper.id}/submit`);
      toast.success("Question paper submitted for review.");
      setSelected(null);
      refresh();
    } catch (err) {
      toast.error(errText(err, "Unable to submit this question paper."));
    } finally {
      setBusy(false);
    }
  };

  const applyReview = async (event) => {
    event.preventDefault();
    if (!selected || !reviewAction) return;
    setBusy(true);
    try {
      await api.post(`/question-papers/${selected.id}/review`, {
        action: reviewAction,
        comment: reviewComment,
      });
      toast.success(`Review ${reviewAction.replaceAll("_", " ")}.`);
      setReviewAction("");
      setReviewComment("");
      await loadDetail(selected);
      refresh();
    } catch (err) {
      toast.error(errText(err, "Unable to record the review decision."));
    } finally {
      setBusy(false);
    }
  };

  const runLifecycleAction = async (paper, action) => {
    setBusy(true);
    try {
      await api.post(`/question-papers/${paper.id}/${action}`);
      toast.success(`Question paper ${action === "publish" ? "published" : action === "restore" ? "restored" : "archived"}.`);
      setSelected(null);
      refresh();
    } catch (err) {
      toast.error(errText(err, `Unable to ${action} this question paper.`));
    } finally {
      setBusy(false);
    }
  };

  const createRevision = async (event) => {
    event.preventDefault();
    if (!selected || !revisionFile) return;
    setBusy(true);
    try {
      const body = new FormData();
      const versionForm = {
        title: selected.title || "",
        description: selected.description || "",
        allocation_id: selected.allocation_id || "",
        exam_type: selected.exam_type || "",
        exam_date: selected.exam_date || "",
        duration_minutes: selected.duration_minutes ?? "",
        maximum_marks: selected.maximum_marks ?? "",
        instructions: selected.instructions || "",
      };
      Object.entries(versionForm).forEach(([key, value]) => {
        if (value !== "") body.append(key, value);
      });
      body.append("file", revisionFile);
      await api.post(`/question-papers/${selected.id}/versions`, body);
      setRevisionFile(null);
      toast.success("A new immutable draft version was created.");
      await loadDetail(selected);
      refresh();
    } catch (err) {
      toast.error(errText(err, "Unable to create a new paper version."));
    } finally {
      setBusy(false);
    }
  };

  const replaceDraftFile = async (event) => {
    event.preventDefault();
    if (!selected || !draftFile) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", draftFile);
      await api.post(`/question-papers/${selected.id}/upload`, body);
      setDraftFile(null);
      toast.success("Draft document replaced.");
      await loadDetail(selected);
      refresh();
    } catch (err) {
      toast.error(errText(err, "Unable to replace the draft document."));
    } finally {
      setBusy(false);
    }
  };

  const download = async (paper) => {
    try {
      const { data } = await api.get(`/question-papers/${paper.id}/download`, { responseType: "blob" });
      const blobUrl = URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = documentName(paper);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      toast.error(errText(err, "Unable to download this question paper."));
    }
  };

  const uniqueOptions = (key, valueKey = key) => {
    const seen = new Set();
    return allocations.filter((allocation) => {
      if (filters.programme_id && key !== "programme_id" && allocation.programme_id !== filters.programme_id) return false;
      if (filters.academic_year_id && key !== "academic_year_id" && allocation.academic_year_id !== filters.academic_year_id) return false;
      if (filters.batch_id && key !== "batch_id" && allocation.batch_id !== filters.batch_id) return false;
      if (filters.semester_id && key !== "semester_id" && allocation.semester_id !== filters.semester_id) return false;
      const id = allocation[valueKey];
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  const canCreate = !!meta?.can_create;
  const canReview = !!meta?.can_review;
  const canPublish = !!meta?.can_publish;
  const canArchive = !!meta?.can_archive;
  const canCreateVersion = canCreate && activeRole !== "student";
  const allowedExtensions = (meta?.upload_types || [])
    .map(({ extension }) => extension)
    .filter(Boolean);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Examinations"
        title="Question Papers"
        subtitle="Prepare, review and release examination papers against verified academic offerings."
        actions={canCreate && (
          <Button onClick={openCreate} className="bg-[#102F59] text-white hover:bg-[#173c6d]">
            <Plus /> New question paper
          </Button>
        )}
      />

      {metaError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {metaError}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className={`grid gap-3 sm:grid-cols-2 ${activeRole === "student" ? "" : "xl:grid-cols-4"}`}>
        {activeRole === "student" ? (
          <StatCard label="Published papers available" value={loading ? "…" : valueFor(summary.by_status?.published, pagination.total)} icon={FileText} testId="question-paper-published" />
        ) : <>
          <StatCard label="Question papers" value={loading ? "…" : valueFor(summary.total, pagination.total)} icon={FileText} testId="question-paper-total" />
          <StatCard label="Drafts" value={loading ? "…" : valueFor(summary.by_status?.draft, "—")} icon={Pencil} testId="question-paper-drafts" />
          <StatCard label="In review" value={loading ? "…" : valueFor(summary.by_status?.submitted, "—")} icon={Clock3} testId="question-paper-review" />
          <StatCard label="Published" value={loading ? "…" : valueFor(summary.by_status?.published, "—")} icon={ShieldCheck} testId="question-paper-published" />
        </>}
      </div>

      <Panel className="overflow-hidden" testId="question-paper-workspace">
        <div className="flex flex-wrap gap-2 border-b border-[#D6E1EE] px-4 pt-3" role="tablist" aria-label="Question paper views">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => { setPage(1); setSearchParams({ tab: item.id }); }}
              className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === item.id ? "border-[#C99A35] text-[#102F59]" : "border-transparent text-[#64788f] hover:text-[#102F59]"}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="space-y-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-1.5 text-sm text-[#4778AD] xl:col-span-2">
              <span className="font-medium text-[#102F59]">Search</span>
              <Input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} placeholder="Title, subject, code or session" />
            </label>
            <SelectField label="Programme" value={filters.programme_id} onChange={(value) => setFilter("programme_id", value)}>
              <option value="">All programmes</option>
              {uniqueOptions("programme_id").map((row) => <option key={row.programme_id} value={row.programme_id}>{row.programme_name}</option>)}
            </SelectField>
            <SelectField label="Academic year" value={filters.academic_year_id} onChange={(value) => setFilter("academic_year_id", value)}>
              <option value="">All academic years</option>
              {uniqueOptions("academic_year_id").map((row) => <option key={row.academic_year_id} value={row.academic_year_id}>{row.academic_year_name}</option>)}
            </SelectField>
            <SelectField label="Batch" value={filters.batch_id} onChange={(value) => setFilter("batch_id", value)}>
              <option value="">All batches</option>
              {uniqueOptions("batch_id").map((row) => <option key={row.batch_id} value={row.batch_id}>{row.batch_name}</option>)}
            </SelectField>
            <SelectField label="Semester" value={filters.semester_id} onChange={(value) => setFilter("semester_id", value)}>
              <option value="">All semesters</option>
              {uniqueOptions("semester_id").map((row) => <option key={row.semester_id} value={row.semester_id}>{row.semester_name}</option>)}
            </SelectField>
            <SelectField label="Subject" value={filters.subject_id} onChange={(value) => setFilter("subject_id", value)}>
              <option value="">All subjects</option>
              {subjects.map((row) => <option key={row.subject_id} value={row.subject_id}>{row.subject_code} · {row.subject_name}</option>)}
            </SelectField>
            <SelectField label="Exam type" value={filters.exam_type} onChange={(value) => setFilter("exam_type", value)}>
              <option value="">All exam types</option>
              {(meta?.exam_types || []).map((examType) => <option key={examType} value={examType}>{titleCase(examType)}</option>)}
            </SelectField>
            {activeRole === "super_admin" && (
              <SelectField label="Status" value={filters.status_filter} onChange={(value) => setFilter("status_filter", value)}>
                <option value="">All statuses</option>
                {(meta?.statuses || []).map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
              </SelectField>
            )}
          </div>

          {loadingMeta && <p className="text-sm text-[#64788f]">Loading academic offerings and permissions…</p>}
          {!loadingMeta && !allocations.length && activeRole !== "student" && (
            <p className="rounded-lg bg-[#F4F8FC] px-3 py-2 text-sm text-[#64788f]">No active academic offerings are available for this account.</p>
          )}

          <div className="overflow-x-auto rounded-lg border border-[#D6E1EE]">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead className="bg-[#F4F8FC] text-xs uppercase tracking-wide text-[#64788f]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Question paper</th>
                  <th className="px-4 py-3 font-semibold">Academic offering</th>
                  <th className="px-4 py-3 font-semibold">Exam</th>
                  <th className="px-4 py-3 font-semibold">Version</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EEF6]">
                {!loading && papers.map((paper) => (
                  <tr key={paper.id} className="align-top hover:bg-[#FAFCFE]">
                    <td className="px-4 py-3">
                      <button type="button" className="text-left font-semibold text-[#102F59] hover:underline" onClick={() => loadDetail(paper)}>
                        {paper.title}
                      </button>
                      <div className="mt-1 text-xs text-[#64788f]">{documentName(paper)}</div>
                    </td>
                    <td className="px-4 py-3 text-[#4778AD]">{academicLabel(paper)}</td>
                    <td className="px-4 py-3 text-[#4778AD]">
                      <div>{titleCase(paper.exam_type || "") || "—"}</div>
                      <div className="mt-1 text-xs">{valueFor(paper.exam_date)}</div>
                    </td>
                    <td className="px-4 py-3 text-[#4778AD]">v{documentVersion(paper)}</td>
                    <td className="px-4 py-3"><StatusPill status={paper.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label="View question paper details" onClick={() => loadDetail(paper)}><Eye /></Button>
                        {(paper.status === "published" || activeRole !== "student") && (
                          <Button variant="ghost" size="icon" aria-label="Download question paper" onClick={() => download(paper)}><ArrowDownToLine /></Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && !papers.length && (
                  <tr><td colSpan="6" className="px-4 py-12 text-center text-[#64788f]">
                    <FileText className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    {error ? "Question papers could not be loaded." : "No question papers match this view and its filters."}
                  </td></tr>
                )}
                {loading && <tr><td colSpan="6" className="px-4 py-12 text-center text-[#64788f]"><LoaderCircle className="mx-auto h-5 w-5 animate-spin" />Loading question papers…</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-3 text-sm text-[#64788f]">
            <span>{pagination.total || 0} records · Page {pagination.page || page} of {pagination.pages || 1}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft /> Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= (pagination.pages || 1) || loading} onClick={() => setPage((current) => current + 1)}>Next <ChevronRight /></Button>
            </div>
          </div>
        </div>
      </Panel>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit draft question paper" : "Create question paper"}</DialogTitle>
            <DialogDescription>Academic selections are taken from active subject allocations. Uploaded files remain private until access is authorized.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitForm} className="space-y-4">
            <Field label="Paper title" required maxLength={180} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
            <label className="grid gap-1.5 text-sm text-[#4778AD]">
              <span className="font-medium text-[#102F59]">Description</span>
              <Textarea rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
            </label>
            <SelectField label="Subject allocation" value={form.allocation_id} required onChange={(value) => {
              setForm((current) => ({ ...current, allocation_id: value }));
            }}>
              <option value="">Select an active subject offering</option>
              {allocations.map((allocation) => (
                <option key={allocation.id} value={allocation.id}>
                  {[allocation.subject_code, allocation.subject_name, allocation.semester_name, allocation.batch_name, allocation.academic_year_name].filter(Boolean).join(" · ")}
                </option>
              ))}
            </SelectField>
            {selectedAllocation && <p className="-mt-2 text-xs text-[#64788f]">{selectedAllocation.programme_name} · {academicLabel(selectedAllocation)}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Exam type" required value={form.exam_type} onChange={(value) => setForm((current) => ({ ...current, exam_type: value }))}>
                <option value="">Select exam type</option>
                {(meta?.exam_types || []).map((examType) => <option key={examType} value={examType}>{titleCase(examType)}</option>)}
              </SelectField>
              <Field label="Exam date" type="date" value={form.exam_date} onChange={(event) => setForm((current) => ({ ...current, exam_date: event.target.value }))} />
              <Field label="Maximum marks" type="number" min="1" step="any" value={form.maximum_marks} onChange={(event) => setForm((current) => ({ ...current, maximum_marks: event.target.value }))} />
              <Field label="Duration (minutes)" type="number" min="1" value={form.duration_minutes} onChange={(event) => setForm((current) => ({ ...current, duration_minutes: event.target.value }))} />
            </div>
            <label className="grid gap-1.5 text-sm text-[#4778AD]">
              <span className="font-medium text-[#102F59]">Instructions</span>
              <Textarea rows={2} maxLength={5000} value={form.instructions} onChange={(event) => setForm((current) => ({ ...current, instructions: event.target.value }))} />
            </label>
            {!editing && (
              <label className="grid gap-1.5 text-sm text-[#4778AD]">
                <span className="font-medium text-[#102F59]">Question-paper file</span>
                <Input
                  type="file"
                  accept={allowedExtensions.join(",")}
                  required
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                />
                <span className="text-xs">Allowed: {allowedExtensions.join(", ")} · Max {(meta?.max_upload_bytes || 20 * 1024 * 1024) / (1024 * 1024)} MiB</span>
              </label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || (!editing && !form.allocation_id)} className="bg-[#102F59] text-white hover:bg-[#173c6d]">
                {busy ? "Saving…" : editing ? "Save draft" : "Upload draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) { setSelected(null); setVersions([]); setReviewAction(""); } }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {selected && <>
            <DialogHeader>
              <DialogTitle className="pr-8">{selected.title}</DialogTitle>
              <DialogDescription>{academicLabel(selected)}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={selected.status} />
              <span className="text-sm text-[#64788f]">{titleCase(selected.exam_type || "")} · {valueFor(selected.exam_date)}</span>
              <span className="text-sm text-[#64788f]">Version {documentVersion(selected)}</span>
            </div>
            {selected.description && <p className="whitespace-pre-wrap text-sm text-[#4778AD]">{selected.description}</p>}
            <div className="flex flex-wrap gap-2 border-y border-[#E7EEF6] py-3">
              {(selected.status === "published" || activeRole !== "student") && (
                <Button variant="outline" onClick={() => download(selected)}><ArrowDownToLine /> Download</Button>
              )}
              {["draft", "returned"].includes(selected.status) && (activeRole === "super_admin" || selected.created_by === user?.id) && (
                <Button variant="outline" onClick={() => openEdit(selected)}><Pencil /> Edit draft</Button>
              )}
              {(selected.status === "draft" || selected.status === "returned")
                && (activeRole === "super_admin" || (activeRole === "faculty" && selected.created_by === user?.id && canCreate)) && (
                <Button onClick={() => submitForReview(selected)} disabled={busy} className="bg-[#102F59] text-white"><Send /> Submit for review</Button>
              )}
              {canReview && ["submitted", "under_review"].includes(selected.status) && (
                <>
                  <Button onClick={() => setReviewAction("approve")} disabled={busy}><Check /> Approve</Button>
                  <Button variant="outline" onClick={() => setReviewAction("return")} disabled={busy}><RotateCcw /> Return for changes</Button>
                  <Button variant="destructive" onClick={() => setReviewAction("reject")} disabled={busy}><X /> Reject</Button>
                </>
              )}
              {canPublish && selected.status === "approved" && (
                <Button onClick={() => runLifecycleAction(selected, "publish")} disabled={busy} className="bg-[#102F59] text-white"><ShieldCheck /> Publish</Button>
              )}
              {canArchive && selected.status === "published" && (
                <Button variant="outline" onClick={() => runLifecycleAction(selected, "archive")} disabled={busy}><Archive /> Archive</Button>
              )}
              {canArchive && selected.status === "archived" && (
                <Button variant="outline" onClick={() => runLifecycleAction(selected, "restore")} disabled={busy}><RotateCcw /> Restore</Button>
              )}
            </div>

            {reviewAction && (
              <form onSubmit={applyReview} className="space-y-3 rounded-lg border border-[#D6E1EE] bg-[#F8FAFD] p-3">
                <p className="text-sm font-semibold text-[#102F59]">Record review: {titleCase(reviewAction)}</p>
                <Textarea
                  value={reviewComment}
                  onChange={(event) => setReviewComment(event.target.value)}
                  placeholder="Review comment"
                  required={reviewAction !== "approve"}
                  rows={3}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setReviewAction("")}>Cancel</Button>
                  <Button type="submit" disabled={busy}>Save review decision</Button>
                </div>
              </form>
            )}

            {["draft", "returned"].includes(selected.status)
              && (activeRole === "super_admin" || (activeRole === "faculty" && selected.created_by === user?.id && canCreate)) && (
              <form onSubmit={replaceDraftFile} className="flex flex-wrap items-end gap-2 rounded-lg border border-[#D6E1EE] p-3">
                <label className="grid min-w-[220px] flex-1 gap-1.5 text-sm text-[#4778AD]">
                  <span className="font-medium text-[#102F59]">{selected.document ? "Replace draft document" : "Attach question-paper document"}</span>
                  <Input type="file" accept={allowedExtensions.join(",")} required onChange={(event) => setDraftFile(event.target.files?.[0] || null)} />
                </label>
                <Button type="submit" variant="outline" disabled={busy || !draftFile}><FilePlus2 /> Save document</Button>
              </form>
            )}

            {canCreateVersion
              && (activeRole === "super_admin" || selected.created_by === user?.id)
              && ["approved", "rejected", "published", "archived"].includes(selected.status)
              && selected.is_current && (
              <form onSubmit={createRevision} className="flex flex-wrap items-end gap-2 rounded-lg border border-[#D6E1EE] p-3">
                <label className="grid min-w-[220px] flex-1 gap-1.5 text-sm text-[#4778AD]">
                  <span className="font-medium text-[#102F59]">Prepare a new revision</span>
                  <Input type="file" accept={allowedExtensions.join(",")} required onChange={(event) => setRevisionFile(event.target.files?.[0] || null)} />
                </label>
                <Button type="submit" variant="outline" disabled={busy || !revisionFile}><FilePlus2 /> Create version</Button>
              </form>
            )}

            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#102F59]"><History className="h-4 w-4" /> Version and review history</h3>
              {versions.length ? (
                <ol className="space-y-2">
                  {versions.map((version, index) => (
                    <li key={version.id || version.version || index} className="rounded-lg bg-[#F4F8FC] px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#102F59]">Version {version.version || index + 1} · {valueFor(version.document?.file_name)}</span>
                        <StatusPill status={version.status || "draft"} />
                      </div>
                      <p className="mt-1 text-xs text-[#64788f]">{valueFor(version.created_at)}{version.actor_name ? ` · ${version.actor_name}` : ""}</p>
                      {(version.lifecycle_history || []).length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-[#D6E1EE] pt-2 text-xs text-[#64788f]">
                          {version.lifecycle_history.filter((event) => !event.action?.startsWith("review_")).map((event) => (
                            <li key={event.id}>
                              {titleCase(event.action || "Update")} · {valueFor(event.created_at)}
                              {event.actor_name ? ` · ${event.actor_name}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-[#64788f]">No earlier versions are available.</p>}
              {(selected.review_history || []).length > 0 && (
                <ol className="space-y-2 border-t border-[#E7EEF6] pt-3">
                  {selected.review_history.map((item, index) => (
                    <li key={item.id || index} className="text-sm">
                      <span className="font-medium text-[#102F59]">{titleCase(item.action || item.status || "Update")}</span>
                      {item.comment && <p className="mt-1 whitespace-pre-wrap text-[#4778AD]">{item.comment}</p>}
                      <p className="mt-1 text-xs text-[#64788f]">{valueFor(item.created_at)}{item.reviewer_name ? ` · ${item.reviewer_name}` : ""}</p>
                    </li>
                  ))}
                </ol>
              )}
              {(selected.lifecycle_history || []).length > 0 && (
                <ol className="space-y-2 border-t border-[#E7EEF6] pt-3">
                  {selected.lifecycle_history.map((item, index) => (
                    <li key={item.id || index} className="text-sm">
                      <span className="font-medium text-[#102F59]">{titleCase(item.action || "Update")}</span>
                      {item.comment && <p className="mt-1 whitespace-pre-wrap text-[#4778AD]">{item.comment}</p>}
                      <p className="mt-1 text-xs text-[#64788f]">{valueFor(item.created_at)}{item.actor_name ? ` · ${item.actor_name}` : ""}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

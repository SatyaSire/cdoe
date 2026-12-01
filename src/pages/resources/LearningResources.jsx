import React, { useEffect, useMemo, useState } from "react";
import {
  Archive, ArrowDownToLine, BookOpen, ExternalLink, FileText, Library, Loader2,
  Pencil, Plus, RotateCcw, Search, Upload,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const PAGE_SIZE = 10;
const EMPTY_FILTERS = {
  resource_type: "", category_id: "", programme_id: "", academic_year_id: "",
  batch_id: "", semester_id: "", subject_id: "",
};
const inputClass = "h-10 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]";
const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD] disabled:cursor-not-allowed disabled:opacity-60";
const statusTone = { draft: "info", published: "success", archived: "muted" };
const resourceLabel = {
  digital_library: "Digital library", study_material: "Study material",
  lecture_notes: "Lecture notes", reference_document: "Reference document",
  presentation: "Presentation", image: "Image", question_resource: "Question resource",
  practical_manual: "Practical manual", assignment: "Assignment",
  external_link: "External link", video_link: "Video link",
};
const formatDate = (value) => value
  ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value))
  : "—";
const formatSize = (value) => {
  if (!Number.isFinite(value)) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};
const allowedTabs = ["all", "digital-library", "study-materials", "categories", "my-uploads", "archived"];

function ResourceForm({ initial, meta, busy, replacement = false, onSave, onCancel }) {
  const [form, setForm] = useState(() => ({
    title: initial?.title || "",
    description: initial?.description || "",
    resource_type: initial?.resource_type || "study_material",
    category_id: initial?.category_id || "",
    allocation_id: initial?.allocation_id || "",
    audience: initial?.audience || ["student", "faculty"],
    link_url: initial?.link_url || "",
    file: null,
  }));
  const [formError, setFormError] = useState("");
  const isEditing = Boolean(initial?.id) && !replacement;
  const needsLink = ["external_link", "video_link"].includes(form.resource_type);
  const selectedFile = form.file;

  const setAudience = (value, checked) => setForm((current) => ({
    ...current,
    audience: checked
      ? [...new Set([...current.audience, value])]
      : current.audience.filter((entry) => entry !== value),
  }));
  const submit = (event) => {
    event.preventDefault();
    setFormError("");
    if (!form.title.trim()) return setFormError("Enter a resource title.");
    if (needsLink && !/^https?:\/\/\S+$/i.test(form.link_url.trim())) {
      return setFormError("Enter a valid HTTP or HTTPS resource URL.");
    }
    if (!isEditing && !needsLink && !selectedFile) return setFormError("Choose a file to upload.");
    if (selectedFile && selectedFile.size > meta.max_upload_bytes) {
      return setFormError(`Files must be ${Math.floor(meta.max_upload_bytes / (1024 * 1024))} MB or smaller.`);
    }
    if (!form.audience.length) return setFormError("Choose at least one audience.");
    onSave({ ...form, title: form.title.trim(), description: form.description.trim() });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="resource-title">Title</Label>
          <Input id="resource-title" required maxLength={180} value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resource-type">Resource type</Label>
          <select id="resource-type" disabled={isEditing || replacement} value={form.resource_type}
            onChange={(event) => setForm({ ...form, resource_type: event.target.value, file: null })}
            className={selectClass}>
            {Object.entries(resourceLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resource-category">Category</Label>
          <select id="resource-category" value={form.category_id}
            onChange={(event) => setForm({ ...form, category_id: event.target.value })} className={selectClass}>
            <option value="">Uncategorized</option>
            {meta.categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </div>
        {!needsLink && (!isEditing || replacement) && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="resource-file">File</Label>
            <Input id="resource-file" type="file" accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.gif,.webp,.pptx,.docx"
              onChange={(event) => setForm({ ...form, file: event.target.files?.[0] || null })}
              className="min-h-10 border-[#D6E1EE] bg-white file:mr-3 file:rounded-md file:border-0 file:bg-[#DCE7F4] file:px-3 file:py-1 file:text-sm file:font-medium file:text-[#102F59]" />
            <p className="text-xs text-[#64788f]">PDF, TXT, Markdown, PNG, JPEG, GIF, WebP, DOCX, or PPTX (maximum 20 MB).</p>
          </div>
        )}
        {isEditing && initial.file_name && (
          <div className="sm:col-span-2 rounded-lg bg-[#F4F8FC] p-3 text-sm text-[#4778AD]">
            Current file: <span className="font-medium text-[#102F59]">{initial.file_name}</span>
          </div>
        )}
        {needsLink && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="resource-link">External URL</Label>
            <Input id="resource-link" type="url" required value={form.link_url}
              onChange={(event) => setForm({ ...form, link_url: event.target.value })}
              placeholder="https://…" className={inputClass} />
          </div>
        )}
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="resource-allocation">Academic offering</Label>
          <select id="resource-allocation" required={meta.role === "faculty"} value={form.allocation_id}
            onChange={(event) => setForm({ ...form, allocation_id: event.target.value })} className={selectClass}>
            <option value="">General resource</option>
            {meta.allocations.map((row) => (
              <option key={row.id} value={row.id}>
                {row.programme_name} · {row.batch_code} · {row.semester_name} · {row.subject_code} {row.subject_name}
              </option>
            ))}
          </select>
          {meta.role === "faculty" && <p className="text-xs text-[#64788f]">Faculty uploads must match an active assigned subject.</p>}
        </div>
        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="text-sm font-medium text-[#172B45]">Visible to</legend>
          <div className="flex flex-wrap gap-5">
            {["student", "faculty"].map((role) => (
              <label key={role} className="inline-flex min-h-10 items-center gap-2 text-sm text-[#172B45]">
                <input type="checkbox" checked={form.audience.includes(role)}
                  onChange={(event) => setAudience(role, event.target.checked)} />
                {role === "student" ? "Students" : "Faculty"}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="resource-description">Description</Label>
          <Textarea id="resource-description" maxLength={5000} value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            className="min-h-24 border-[#D6E1EE]" />
        </div>
      </div>
      {formError && <p role="alert" className="text-sm text-[#b23a52]">{formError}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy} className="bg-[#102F59] text-white hover:bg-[#0d2544]">
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}
          {isEditing ? "Save draft" : "Save as draft"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CategoryManager({ categories, busy, onSave, onToggle }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return setError("Enter a category name.");
    setError("");
    const saved = await onSave({ name: name.trim(), description: description.trim() }, editing?.id);
    if (saved) {
      setName("");
      setDescription("");
      setEditing(null);
    }
  };
  const beginEdit = (category) => {
    setEditing(category);
    setName(category.name);
    setDescription(category.description || "");
  };
  const cancelEdit = () => {
    setEditing(null);
    setName("");
    setDescription("");
    setError("");
  };
  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="grid gap-3 rounded-xl border border-[#D6E1EE] bg-[#F8FAFD] p-4 md:grid-cols-[1fr_2fr_auto] md:items-end">
        <div className="space-y-1.5"><Label htmlFor="category-name">Category name</Label><Input id="category-name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></div>
        <div className="space-y-1.5"><Label htmlFor="category-description">Description</Label><Input id="category-description" value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} /></div>
        <div className="flex gap-2">
          {editing && <Button type="button" variant="outline" disabled={busy} onClick={cancelEdit}>Cancel</Button>}
          <Button disabled={busy} className="bg-[#102F59] text-white">{editing ? <Pencil /> : <Plus />}{editing ? "Save category" : "Add category"}</Button>
        </div>
        {error && <p role="alert" className="text-sm text-[#b23a52] md:col-span-3">{error}</p>}
      </form>
      {!categories.length ? <EmptyState title="No resource categories" description="Create a category to organize learning resources." /> : (
        <div className="overflow-hidden rounded-xl border border-[#D6E1EE]">
          <Table>
            <TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
            <TableBody>{categories.map((category) => (
              <TableRow key={category.id}>
                <TableCell className="font-medium text-[#102F59]">{category.name}</TableCell>
                <TableCell className="max-w-sm text-[#64788f]">{category.description || "—"}</TableCell>
                <TableCell><StatusBadge tone={category.status === "active" ? "success" : "muted"}>{category.status}</StatusBadge></TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    {category.status === "active" && <Button size="icon" variant="ghost" disabled={busy}
                      onClick={() => beginEdit(category)} title="Edit category" aria-label={`Edit category ${category.name}`}><Pencil /></Button>}
                    <Button size="sm" variant="outline" disabled={busy}
                      onClick={() => onToggle(category)} aria-label={`${category.status === "active" ? "Archive" : "Restore"} category ${category.name}`}>
                      {category.status === "active" ? <Archive /> : <RotateCcw />}
                      {category.status === "active" ? "Archive" : "Restore"}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export default function LearningResources() {
  const { activeRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab") || "all";
  const isAdmin = activeRole === "super_admin";
  const canViewUploads = ["super_admin", "faculty"].includes(activeRole);
  const tab = allowedTabs.includes(requestedTab)
    && (requestedTab !== "categories" && requestedTab !== "archived" || isAdmin)
    && (requestedTab !== "my-uploads" || canViewUploads)
    ? requestedTab : "all";
  const [meta, setMeta] = useState(null);
  const [categoryRows, setCategoryRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [resources, setResources] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ sort_by: "created_at", sort_order: "desc" });
  const [loading, setLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [detail, setDetail] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [categoryArchiveTarget, setCategoryArchiveTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [categoryBusy, setCategoryBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/learning-resources/meta").then(({ data }) => {
      if (active) {
        setMeta({ ...data, role: activeRole });
        setMetaError("");
      }
    }).catch((err) => {
      if (active) setMetaError(errText(err, "Unable to load Learning Resources permissions and filters."));
    });
    return () => { active = false; };
  }, [activeRole]);

  useEffect(() => {
    if (!isAdmin || tab !== "categories") return undefined;
    let active = true;
    api.get("/learning-resources/categories", { params: { include_archived: true } })
      .then(({ data }) => { if (active) setCategoryRows(data.categories || []); })
      .catch((err) => { if (active) toast.error(errText(err, "Unable to load resource categories.")); });
    return () => { active = false; };
  }, [isAdmin, tab, refreshKey]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      const params = Object.fromEntries(Object.entries({
        ...filters, search, page, page_size: PAGE_SIZE, tab,
        ...sort,
      }).filter(([, value]) => value !== ""));
      try {
        const [listResponse, summaryResponse] = await Promise.all([
          api.get("/learning-resources", { params }),
          api.get("/learning-resources/summary"),
        ]);
        if (active) {
          setResources(listResponse.data.resources || []);
          setPagination(listResponse.data.pagination || { page: 1, pages: 1, total: 0 });
          setSummary(summaryResponse.data);
        }
      } catch (err) {
        if (active) setError(errText(err, "Unable to load learning resources. Check the service and try again."));
      } finally {
        if (active) setLoading(false);
      }
    }, search ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters, search, page, tab, sort, refreshKey]);

  useEffect(() => {
    if (!allowedTabs.includes(requestedTab) || tab !== requestedTab) {
      setSearchParams({}, { replace: true });
    }
  }, [requestedTab, tab, setSearchParams]);

  const setFilter = (key, value) => {
    setPage(1);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      const clearMap = {
        programme_id: ["academic_year_id", "batch_id", "semester_id", "subject_id"],
        academic_year_id: ["batch_id", "semester_id", "subject_id"],
        batch_id: ["semester_id", "subject_id"],
        semester_id: ["subject_id"],
      };
      (clearMap[key] || []).forEach((field) => { next[field] = ""; });
      return next;
    });
  };
  const options = meta?.allocations || [];
  const programmes = useMemo(() => [...new Map(options.map((row) => [row.programme_id, row])).values()], [options]);
  const years = options.filter((row) => !filters.programme_id || row.programme_id === filters.programme_id);
  const academicYears = [...new Map(years.map((row) => [row.academic_year_id, row])).values()];
  const batches = years.filter((row) => !filters.academic_year_id || row.academic_year_id === filters.academic_year_id);
  const batchOptions = [...new Map(batches.map((row) => [row.batch_id, row])).values()];
  const semesters = batches.filter((row) => !filters.batch_id || row.batch_id === filters.batch_id);
  const semesterOptions = [...new Map(semesters.map((row) => [row.semester_id, row])).values()];
  const subjects = semesters.filter((row) => !filters.semester_id || row.semester_id === filters.semester_id);

  const refresh = () => setRefreshKey((value) => value + 1);
  const submitResource = async (form) => {
    setBusy(true);
    try {
      let response;
      if (replaceTarget) {
        const body = new FormData();
        body.append("title", form.title);
        body.append("description", form.description);
        body.append("resource_type", form.resource_type);
        body.append("category_id", form.category_id || "");
        body.append("audience", form.audience.join(","));
        body.append("file", form.file);
        response = await api.post(`/learning-resources/${replaceTarget.id}/replace`, body);
      } else if (editing) {
        response = await api.put(`/learning-resources/${editing.id}`, {
          title: form.title, description: form.description, resource_type: form.resource_type,
          category_id: form.category_id || null, allocation_id: form.allocation_id || null,
          audience: form.audience, link_url: form.link_url || null,
        });
      } else if (["external_link", "video_link"].includes(form.resource_type)) {
        response = await api.post("/learning-resources", {
          title: form.title, description: form.description, resource_type: form.resource_type,
          category_id: form.category_id || null, allocation_id: form.allocation_id || null,
          audience: form.audience, link_url: form.link_url,
        });
      } else {
        const body = new FormData();
        body.append("title", form.title);
        body.append("description", form.description);
        body.append("resource_type", form.resource_type);
        body.append("category_id", form.category_id || "");
        body.append("allocation_id", form.allocation_id || "");
        body.append("audience", form.audience.join(","));
        body.append("file", form.file);
        response = await api.post("/learning-resources/upload", body);
      }
      toast.success(replaceTarget
        ? "Replacement saved as a draft. Publish it to make it current."
        : editing ? "Draft updated." : "Resource saved as a draft.");
      setDialogOpen(false);
      setEditing(null);
      setReplaceTarget(null);
      refresh();
      return response.data.resource;
    } catch (err) {
      toast.error(errText(err, "The resource could not be saved."));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (resource, action) => {
    setBusy(true);
    try {
      await api.post(`/learning-resources/${resource.id}/${action}`);
      toast.success(action === "publish" ? "Resource published." : action === "restore" ? "Resource restored." : "Resource archived.");
      setArchiveTarget(null);
      refresh();
    } catch (err) {
      toast.error(errText(err, "The resource status could not be changed."));
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (resource) => {
    try {
      const { data } = await api.get(`/learning-resources/${resource.id}`);
      setDetail(data.resource);
    } catch (err) {
      toast.error(errText(err, "Unable to open the resource details."));
    }
  };
  const download = async (resource) => {
    try {
      const { data } = await api.get(`/learning-resources/${resource.id}/download`, { responseType: "blob" });
      const url = window.URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = resource.file_name || "learning-resource";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(errText(err, "The resource could not be downloaded."));
    }
  };

  const saveCategory = async (payload, categoryId) => {
    setCategoryBusy(true);
    try {
      const { data } = categoryId
        ? await api.patch(`/learning-resources/categories/${categoryId}`, payload)
        : await api.post("/learning-resources/categories", payload);
      toast.success(categoryId ? "Resource category updated." : "Resource category created.");
      refresh();
      if (data.category) {
        setCategoryRows((current) => categoryId
          ? current.map((row) => row.id === categoryId ? data.category : row)
          : [...current, data.category].sort((left, right) => left.name.localeCompare(right.name)));
        setMeta((current) => current && ({
          ...current,
          categories: categoryId
            ? current.categories.map((row) => row.id === categoryId ? data.category : row)
            : [...current.categories, data.category].sort((left, right) => left.name.localeCompare(right.name)),
        }));
      }
      return true;
    } catch (err) {
      toast.error(errText(err, "The category could not be saved."));
      return false;
    } finally {
      setCategoryBusy(false);
    }
  };
  const toggleCategory = async (category) => {
    setCategoryBusy(true);
    try {
      const { data } = await api.patch(`/learning-resources/categories/${category.id}`, {
        status: category.status === "active" ? "archived" : "active",
      });
      toast.success(category.status === "active" ? "Category archived." : "Category restored.");
      if (category.status === "active") setCategoryArchiveTarget(null);
      setCategoryRows((current) => current.map((row) => row.id === category.id ? data.category : row));
      setMeta((current) => current && ({
        ...current,
        categories: data.category.status === "active"
          ? [...current.categories.filter((row) => row.id !== category.id), data.category].sort((left, right) => left.name.localeCompare(right.name))
          : current.categories.filter((row) => row.id !== category.id),
      }));
      refresh();
    } catch (err) {
      toast.error(errText(err, "The category could not be updated."));
    } finally {
      setCategoryBusy(false);
    }
  };
  const requestCategoryToggle = (category) => {
    if (category.status === "active") setCategoryArchiveTarget(category);
    else toggleCategory(category);
  };

  if (!meta && !metaError) return <Spinner />;
  const tabs = [
    ["all", "All Resources"],
    ["digital-library", "Digital Library"],
    ["study-materials", "Study Materials"],
    ...(isAdmin ? [["categories", "Categories"]] : []),
    ...(canViewUploads ? [["my-uploads", "My Uploads"]] : []),
    ...(isAdmin ? [["archived", "Archived"]] : []),
  ];
  const categories = meta?.categories || [];

  return (
    <div className="space-y-6">
      <PageHeader title="Learning Resources" subtitle="Manage and access academic materials across programmes, batches, semesters and subjects." actions={
        meta?.can_upload && <Button onClick={() => { setEditing(null); setDialogOpen(true); }} className="bg-[#102F59] text-white hover:bg-[#0d2544]"><Upload /> Upload Resource</Button>
      } />
      {metaError && <div role="alert" className="rounded-xl border border-[#e4b7bf] bg-[#fff5f6] p-4 text-sm text-[#9b3044]">{metaError}</div>}
      {summary && (
        <div className={`grid gap-4 sm:grid-cols-2 ${isAdmin ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          <StatCard label="Total Published Resources" value={summary.total_published} icon={FileText} />
          <StatCard label="Study Materials" value={summary.study_materials} icon={BookOpen} />
          <StatCard label="Digital Library Items" value={summary.digital_library_items} icon={Library} />
          {isAdmin && <StatCard label="Drafts" value={summary.drafts} icon={Pencil} />}
        </div>
      )}
      <section className="overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white">
        <div role="tablist" aria-label="Learning resource views" className="flex gap-1 overflow-x-auto border-b border-[#D6E1EE] px-3 pt-3">
          {tabs.map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value}
              onClick={() => { setPage(1); setSearchParams(value === "all" ? {} : { tab: value }); }}
              className={`min-h-10 shrink-0 rounded-t-lg px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#C99A35] ${
                tab === value ? "border-b-2 border-[#C99A35] bg-[#F4F8FC] text-[#102F59]" : "text-[#64788f] hover:bg-[#F4F8FC] hover:text-[#102F59]"
              }`}>{label}</button>
          ))}
        </div>
        <div className="p-4 sm:p-5">
          {tab === "categories" && isAdmin ? (
            <CategoryManager categories={categoryRows} busy={categoryBusy} onSave={saveCategory} onToggle={requestCategoryToggle} />
          ) : (
            <>
              <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="relative">
                  <Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64788f]" />
                  <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                    aria-label="Search resources by title or description" placeholder="Search title or description"
                    className={`${inputClass} pl-9`} />
                </div>
                <select aria-label="Filter by resource type" value={filters.resource_type}
                  onChange={(event) => setFilter("resource_type", event.target.value)} className={selectClass}>
                  <option value="">All resource types</option>
                  {Object.entries(resourceLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <select aria-label="Filter by category" value={filters.category_id}
                  onChange={(event) => setFilter("category_id", event.target.value)} className={selectClass}>
                  <option value="">All categories</option>
                  {categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </select>
                {isAdmin && <select aria-label="Filter by publication status" value={filters.status_filter || ""}
                  onChange={(event) => setFilter("status_filter", event.target.value)} className={selectClass}>
                  <option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
                </select>}
                <select aria-label="Sort resources" value={`${sort.sort_by}:${sort.sort_order}`}
                  onChange={(event) => {
                    const [sort_by, sort_order] = event.target.value.split(":");
                    setPage(1);
                    setSort({ sort_by, sort_order });
                  }} className={selectClass}>
                  <option value="created_at:desc">Newest first</option>
                  <option value="updated_at:desc">Recently updated</option>
                  <option value="title:asc">Title A to Z</option>
                  <option value="title:desc">Title Z to A</option>
                  <option value="published_at:desc">Publication date</option>
                </select>
                <select aria-label="Filter by programme" value={filters.programme_id} onChange={(event) => setFilter("programme_id", event.target.value)} className={selectClass}>
                  <option value="">All programmes</option>{programmes.map((row) => <option key={row.programme_id} value={row.programme_id}>{row.programme_name}</option>)}
                </select>
                <select aria-label="Filter by academic year" value={filters.academic_year_id} onChange={(event) => setFilter("academic_year_id", event.target.value)} className={selectClass}>
                  <option value="">All academic years</option>{academicYears.map((row) => <option key={row.academic_year_id} value={row.academic_year_id}>{row.academic_year_name}</option>)}
                </select>
                <select aria-label="Filter by batch" value={filters.batch_id} onChange={(event) => setFilter("batch_id", event.target.value)} className={selectClass}>
                  <option value="">All batches</option>{batchOptions.map((row) => <option key={row.batch_id} value={row.batch_id}>{row.batch_code}</option>)}
                </select>
                <select aria-label="Filter by semester" value={filters.semester_id} onChange={(event) => setFilter("semester_id", event.target.value)} className={selectClass}>
                  <option value="">All semesters</option>{semesterOptions.map((row) => <option key={row.semester_id} value={row.semester_id}>{row.semester_name}</option>)}
                </select>
                <select aria-label="Filter by subject" value={filters.subject_id} onChange={(event) => setFilter("subject_id", event.target.value)} className={selectClass}>
                  <option value="">All subjects</option>{subjects.map((row) => <option key={row.subject_id} value={row.subject_id}>{row.subject_code} · {row.subject_name}</option>)}
                </select>
              </div>
              {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e4b7bf] bg-[#fff5f6] p-4 text-sm text-[#9b3044]">
                <span>{error}</span><Button variant="outline" size="sm" onClick={refresh}>Retry</Button>
              </div>}
              {loading && !resources.length ? <Spinner /> : resources.length ? (
                <>
                  <div className="overflow-x-auto rounded-xl border border-[#D6E1EE]">
                    <Table>
                      <TableHeader><TableRow><TableHead>Resource</TableHead><TableHead>Type / Category</TableHead><TableHead>Academic offering</TableHead><TableHead>Status</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                      <TableBody>{resources.map((resource) => (
                        <TableRow key={resource.id}>
                          <TableCell className="min-w-52">
                            <button type="button" onClick={() => openDetail(resource)} className="text-left font-semibold text-[#102F59] hover:underline focus-visible:rounded-sm" aria-label={`View ${resource.title}`}>
                              {resource.title}
                            </button>
                            <p className="mt-1 max-w-xs truncate text-xs text-[#64788f]">{resource.description || resource.file_name || resource.link_url || "No description"}</p>
                          </TableCell>
                          <TableCell className="min-w-36">
                            <div className="text-sm text-[#172B45]">{resourceLabel[resource.resource_type] || resource.resource_type}</div>
                            <div className="text-xs text-[#64788f]">{resource.category?.name || "Uncategorized"}</div>
                          </TableCell>
                          <TableCell className="min-w-48 text-sm text-[#64788f]">
                            {resource.academic_context
                              ? <>{resource.academic_context.batch_code} · {resource.academic_context.semester_name}<br />{resource.academic_context.subject_code} · {resource.academic_context.subject_name}</>
                              : "General"}
                          </TableCell>
                          <TableCell><StatusBadge tone={statusTone[resource.status]}>{resource.status}</StatusBadge></TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-[#64788f]">{formatDate(resource.updated_at)}</TableCell>
                          <TableCell><div className="flex justify-end gap-1">
                            {resource.status === "draft" && meta?.can_upload && (
                              <>
                                <Button size="icon" variant="ghost" title="Edit draft" aria-label={`Edit ${resource.title}`} onClick={() => { setEditing(resource); setDialogOpen(true); }}><Pencil /></Button>
                                {isAdmin && <Button size="sm" onClick={() => changeStatus(resource, "publish")} disabled={busy}>Publish</Button>}
                              </>
                            )}
                            {isAdmin && resource.status === "published" && resource.file_name && <Button size="icon" variant="ghost" title="Upload replacement version" aria-label={`Replace file for ${resource.title}`} onClick={() => { setEditing(resource); setReplaceTarget(resource); setDialogOpen(true); }}><Upload /></Button>}
                            {resource.status === "published" && (resource.file_name
                              ? <Button size="icon" variant="ghost" title="Download resource" aria-label={`Download ${resource.title}`} onClick={() => download(resource)}><ArrowDownToLine /></Button>
                              : <a className="grid h-9 w-9 place-items-center rounded-md text-[#102F59] transition-colors hover:bg-[#DCE7F4] focus-visible:ring-2 focus-visible:ring-[#C99A35]" href={resource.link_url} target="_blank" rel="noopener noreferrer" title="Open external resource" aria-label={`Open ${resource.title}`}><ExternalLink className="h-4 w-4" /></a>
                            )}
                            {isAdmin && resource.status === "published" && <Button size="icon" variant="ghost" title="Archive resource" aria-label={`Archive ${resource.title}`} onClick={() => setArchiveTarget(resource)}><Archive /></Button>}
                            {isAdmin && resource.status === "archived" && <Button size="icon" variant="ghost" title="Restore resource" aria-label={`Restore ${resource.title}`} onClick={() => changeStatus(resource, "restore")} disabled={busy}><RotateCcw /></Button>}
                          </div></TableCell>
                        </TableRow>
                      ))}</TableBody>
                    </Table>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#64788f]">
                    <span>{pagination.total} resources · Page {pagination.page} of {pagination.pages}</span>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                      <Button variant="outline" size="sm" disabled={page >= pagination.pages || loading} onClick={() => setPage((value) => value + 1)}>Next</Button>
                    </div>
                  </div>
                </>
              ) : loading ? <Spinner /> : <EmptyState title="No learning resources found" description={error ? "The resource list could not be refreshed." : "Try a different search or filter, or upload a resource if your role allows it."} />}
            </>
          )}
        </div>
      </section>

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) { setEditing(null); setReplaceTarget(null); } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{replaceTarget ? "Replace resource file" : editing ? "Edit draft resource" : "Upload resource"}</DialogTitle><DialogDescription>{replaceTarget ? "A new draft version will be created. The published file remains available until this version is published." : "Resources are saved as drafts and require administrator publication."}</DialogDescription></DialogHeader>
          {meta && <ResourceForm key={`${editing?.id || "new"}-${replaceTarget ? "replacement" : "regular"}`} initial={editing} replacement={Boolean(replaceTarget)} meta={meta} busy={busy} onSave={submitResource} onCancel={() => { setDialogOpen(false); setEditing(null); setReplaceTarget(null); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{detail?.title}</DialogTitle><DialogDescription>{resourceLabel[detail?.resource_type] || detail?.resource_type}</DialogDescription></DialogHeader>
          {detail && <div className="space-y-4 text-sm">
            <p className="whitespace-pre-wrap text-[#475b70]">{detail.description || "No description provided."}</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-xs text-[#64788f]">Category</dt><dd className="font-medium">{detail.category?.name || "Uncategorized"}</dd></div>
              <div><dt className="text-xs text-[#64788f]">Status</dt><dd><StatusBadge tone={statusTone[detail.status]}>{detail.status}</StatusBadge></dd></div>
              <div><dt className="text-xs text-[#64788f]">Uploaded by</dt><dd className="font-medium">{detail.uploaded_by || "—"}</dd></div>
              <div><dt className="text-xs text-[#64788f]">Published</dt><dd className="font-medium">{formatDate(detail.published_at)}</dd></div>
              <div><dt className="text-xs text-[#64788f]">File</dt><dd className="font-medium">{detail.file_name || "External resource"}{detail.file_size ? ` · ${formatSize(detail.file_size)}` : ""}</dd></div>
              <div><dt className="text-xs text-[#64788f]">Version</dt><dd className="font-medium">{detail.version}</dd></div>
              {detail.academic_context && <div className="sm:col-span-2"><dt className="text-xs text-[#64788f]">Academic offering</dt><dd className="font-medium">{detail.academic_context.programme_name} · {detail.academic_context.batch_code} · {detail.academic_context.semester_name} · {detail.academic_context.subject_code} {detail.academic_context.subject_name}</dd></div>}
            </dl>
            {detail.status === "published" && (detail.link_url
              ? <a href={detail.link_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#102F59] px-4 text-sm font-medium text-white hover:bg-[#0d2544]"><ExternalLink /> Open external resource</a>
              : <Button onClick={() => download(detail)}><ArrowDownToLine /> Download resource</Button>
            )}
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setDetail(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(archiveTarget)} onOpenChange={(open) => { if (!open) setArchiveTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Archive this resource?</AlertDialogTitle>
            <AlertDialogDescription>“{archiveTarget?.title}” will no longer be visible to students or faculty. It can be restored by an administrator.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); if (archiveTarget) changeStatus(archiveTarget, "archive"); }}>Archive resource</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(categoryArchiveTarget)} onOpenChange={(open) => { if (!open && !categoryBusy) setCategoryArchiveTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Archive this category?</AlertDialogTitle>
            <AlertDialogDescription>“{categoryArchiveTarget?.name}” will no longer be available for new resources. Existing resources in this category will remain unchanged.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={categoryBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={categoryBusy} onClick={(event) => { event.preventDefault(); if (categoryArchiveTarget) toggleCategory(categoryArchiveTarget); }}>Archive category</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

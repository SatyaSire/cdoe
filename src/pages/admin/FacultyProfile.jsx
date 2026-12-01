import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, BookOpen, BriefcaseBusiness, CalendarDays, Edit3, Loader2,
  Mail, Phone, Plus, ShieldCheck, Trash2, UserRound,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader, Panel } from "@/components/common/DashboardBits";
import { Spinner, EmptyState } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import FacultyForm, { facultyToForm } from "@/pages/admin/FacultyForm";

const statusTone = { active: "success", inactive: "muted", suspended: "danger" };
const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(value)) : "—";

function Detail({ label, value, icon: Icon }) {
  return (
    <div className="flex gap-3 rounded-xl bg-[#F4F8FC] p-3.5">
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#4778AD]" />}
      <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#4778AD]">{label}</div><div className="mt-0.5 break-words text-sm font-medium text-[#172B45]">{value || "—"}</div></div>
    </div>
  );
}

function assignmentInitial(meta) {
  const first = meta?.subjects?.[0];
  return {
    subject_code: first?.code || "",
    admission_year: first?.admission_year || meta?.admission_years?.[0] || "",
    batch: first?.batch || meta?.batches?.[0] || "",
    semester: first?.semester || meta?.semesters?.[0] || 1,
    status: "active",
  };
}

function AssignmentDialog({ open, onOpenChange, meta, assignment, busy, onSave }) {
  const [form, setForm] = useState(assignmentInitial(meta));

  useEffect(() => {
    if (!open) return;
    setForm(assignment ? {
      subject_code: assignment.code,
      admission_year: assignment.admission_year || assignment.batch,
      batch: assignment.batch,
      semester: assignment.semester,
      status: assignment.status || "active",
    } : assignmentInitial(meta));
  }, [open, assignment, meta]);

  const subjects = useMemo(() => (meta?.subjects || []).filter((s) =>
    s.admission_year === form.admission_year && Number(s.semester) === Number(form.semester)
  ), [meta, form.admission_year, form.semester]);

  useEffect(() => {
    if (subjects.length && !subjects.some((s) => s.code === form.subject_code)) {
      setForm((f) => ({ ...f, subject_code: subjects[0].code }));
    }
  }, [subjects, form.subject_code]);

  const setYear = (value) => setForm((f) => ({ ...f, admission_year: value, batch: value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-[#102F59]">{assignment ? "Edit subject assignment" : "Assign subject"}</DialogTitle>
          <DialogDescription>Subjects are loaded from the configured academic catalogue.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Admission year / batch</Label>
            <select value={form.admission_year} onChange={(e) => setYear(e.target.value)} className={selectClass}>
              {(meta?.admission_years || []).map((v) => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Semester</Label>
            <select value={form.semester} onChange={(e) => setForm((f) => ({ ...f, semester: Number(e.target.value) }))} className={selectClass}>
              {(meta?.semesters || []).map((v) => <option key={v} value={v}>Semester {v}</option>)}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label>Subject</Label>
            <select value={form.subject_code} onChange={(e) => setForm((f) => ({ ...f, subject_code: e.target.value }))} className={selectClass} disabled={!subjects.length}>
              {!subjects.length && <option value="">No subjects configured</option>}
              {subjects.map((s) => <option key={`${s.admission_year}-${s.semester}-${s.code}`} value={s.code}>{s.code} — {s.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Assignment status</Label>
            <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className={selectClass}>
              {(meta?.assignment_statuses || ["active", "inactive", "completed"]).map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}
            </select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy || !form.subject_code} onClick={() => onSave(form)} className="bg-[#102F59] hover:bg-[#0d2544]">
            {busy && <Loader2 className="animate-spin" />} {assignment ? "Save assignment" : "Assign subject"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FacultyProfile() {
  const { facultyId } = useParams();
  const navigate = useNavigate();
  const [faculty, setFaculty] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [statusAction, setStatusAction] = useState(null);
  const [assignmentDialog, setAssignmentDialog] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [removeAssignment, setRemoveAssignment] = useState(null);

  const load = useCallback(() => {
    setError("");
    Promise.all([api.get(`/admin/faculty/${facultyId}`), api.get("/admin/faculty/meta")])
      .then(([profile, metadata]) => { setFaculty(profile.data.faculty); setMeta(metadata.data); })
      .catch((e) => setError(errText(e, "Unable to load faculty profile.")));
  }, [facultyId]);

  useEffect(load, [load]);

  const saveProfile = async (payload) => {
    setBusy(true);
    setFormErrors({});
    try {
      const { data } = await api.put(`/admin/faculty/${facultyId}`, payload);
      setFaculty(data.faculty);
      setEditing(false);
      toast.success("Faculty profile updated.");
    } catch (e) {
      setFormErrors(e?.response?.data?.detail?.errors || {});
      toast.error(errText(e, "Please review the highlighted information."));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async () => {
    setBusy(true);
    try {
      await api.patch(`/admin/faculty/${facultyId}/status`, { status: statusAction });
      toast.success(`Faculty account ${statusAction === "active" ? "activated" : statusAction}.`);
      setStatusAction(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveAssignment = async (payload) => {
    setBusy(true);
    try {
      if (editingAssignment) {
        await api.put(`/admin/faculty/${facultyId}/assignments/${editingAssignment.id}`, payload);
      } else {
        await api.post(`/admin/faculty/${facultyId}/assignments`, payload);
      }
      toast.success(editingAssignment ? "Assignment updated." : "Subject assigned.");
      setAssignmentDialog(false);
      setEditingAssignment(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const deleteAssignment = async () => {
    setBusy(true);
    try {
      await api.delete(`/admin/faculty/${facultyId}/assignments/${removeAssignment.id}`);
      toast.success("Assignment ended and retained in history.");
      setRemoveAssignment(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <EmptyState title="Unable to load faculty profile" description={error} action={<Button variant="outline" onClick={() => navigate("/admin/faculty-management")}>Back to faculty</Button>} />;
  if (!faculty || !meta) return <Spinner label="Loading faculty profile" />;

  const profile = faculty.faculty_profile || {};
  const assignments = profile.assignments || profile.assigned_subjects || [];
  const batches = [...new Set(assignments.map((a) => a.batch).filter(Boolean))];
  const semesters = [...new Set(assignments.map((a) => a.semester).filter(Boolean))].sort();

  if (editing) {
    return (
      <div>
        <PageHeader eyebrow="Faculty Management" title={`Edit ${faculty.full_name}`} subtitle="Update personal, professional and account information."
          actions={<Button variant="outline" onClick={() => setEditing(false)} className="border-[#D6E1EE]"><ArrowLeft /> Cancel editing</Button>} />
        <FacultyForm initial={facultyToForm(faculty)} meta={meta} errors={formErrors} busy={busy} onSubmit={saveProfile} submitLabel="Save changes" lockStatus />
      </div>
    );
  }

  const actionCopy = {
    active: { title: "Activate faculty account?", description: "The faculty member will be able to sign in and use assigned faculty features.", button: "Activate account" },
    inactive: { title: "Deactivate faculty account?", description: "Current sessions will be revoked and sign-in will be blocked until the account is activated again.", button: "Deactivate account" },
    suspended: { title: "Suspend faculty account?", description: "Current sessions will be revoked and all faculty access will be blocked until reinstated.", button: "Suspend account" },
  };

  return (
    <div>
      <PageHeader eyebrow="Faculty Management" title={faculty.full_name} subtitle={`${profile.faculty_id || faculty.reference_number || "Faculty"} · ${profile.designation || "Designation not set"}`}
        actions={<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => navigate("/admin/faculty-management")} className="border-[#D6E1EE]"><ArrowLeft /> Back</Button><Button onClick={() => setEditing(true)} className="bg-[#102F59] hover:bg-[#0d2544]"><Edit3 /> Edit profile</Button></div>} />

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <Panel title="Faculty overview">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#102F59] text-xl font-semibold text-white">
              {faculty.full_name.split(" ").filter(Boolean).slice(0, 2).map((v) => v[0]).join("")}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-semibold text-[#102F59]">{faculty.full_name}</h2><StatusBadge tone={statusTone[faculty.account_status]}>{faculty.account_status}</StatusBadge>{faculty.is_demo && <StatusBadge tone="gold">Demo</StatusBadge>}</div>
              <p className="mt-1 text-sm text-[#4778AD]">{profile.designation || "—"} · {profile.department || "—"}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Detail icon={Mail} label="Email" value={faculty.email} />
            <Detail icon={Phone} label="Mobile" value={faculty.mobile ? `${faculty.country_code} ${faculty.mobile}` : "—"} />
            <Detail icon={UserRound} label="Faculty ID" value={profile.faculty_id || faculty.reference_number} />
            <Detail icon={BriefcaseBusiness} label="Experience" value={profile.professional_experience} />
            <Detail icon={BookOpen} label="Assigned subjects" value={`${assignments.length} subject${assignments.length === 1 ? "" : "s"}`} />
            <Detail icon={CalendarDays} label="Batches / semesters" value={`${batches.join(", ") || "—"} · ${semesters.length ? `Sem ${semesters.join(", ")}` : "—"}`} />
          </div>
        </Panel>

        <Panel title="Account access">
          <div className="rounded-xl bg-[#F4F8FC] p-4">
            <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-[#4778AD]" /><span className="font-semibold text-[#102F59]">Faculty role</span></div>
            <p className="mt-2 text-xs leading-5 text-[#4778AD]">{(profile.permissions || []).length} permission{(profile.permissions || []).length === 1 ? "" : "s"} enabled. Authorization is enforced by the backend.</p>
          </div>
          <div className="mt-4 grid gap-2">
            {faculty.account_status !== "active" && <Button onClick={() => setStatusAction("active")} className="bg-[#2f7d5b] hover:bg-[#276a4d]">{faculty.account_status === "suspended" ? "Reinstate account" : "Activate account"}</Button>}
            {faculty.account_status === "active" && <Button variant="outline" onClick={() => setStatusAction("inactive")} className="border-[#D6E1EE] text-[#172B45]">Deactivate account</Button>}
            {faculty.account_status !== "suspended" && <Button variant="outline" onClick={() => setStatusAction("suspended")} className="border-[#b23a52]/40 text-[#b23a52] hover:bg-[#fbe6ea]">Suspend account</Button>}
          </div>
        </Panel>
      </div>

      <Panel title="Professional details" className="mb-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Designation" value={profile.designation} />
          <Detail label="Department" value={profile.department} />
          <Detail label="Qualification" value={profile.qualification} />
          <Detail label="Specialization" value={profile.specialization} />
          <div className="sm:col-span-2 lg:col-span-4"><Detail label="Profile description" value={profile.description} /></div>
          <Detail label="Created" value={formatDate(faculty.created_at)} />
          <Detail label="Last updated" value={formatDate(faculty.updated_at)} />
        </div>
      </Panel>

      <Panel title="Subject and batch assignments" action={<Button size="sm" onClick={() => { setEditingAssignment(null); setAssignmentDialog(true); }} className="bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Assign subject</Button>}>
        {assignments.length === 0 ? (
          <EmptyState icon={BookOpen} title="No subjects assigned" description="Assign a configured subject, batch and semester to this faculty member." />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>Batch</TableHead><TableHead>Semester</TableHead><TableHead>Assigned</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>{assignments.map((assignment) => (
                  <TableRow key={assignment.id || `${assignment.code}-${assignment.batch}-${assignment.semester}`}>
                    <TableCell><div className="font-medium text-[#102F59]">{assignment.name}</div><div className="font-mono text-xs text-[#4778AD]">{assignment.code}</div></TableCell>
                    <TableCell>{assignment.batch}</TableCell><TableCell>Semester {assignment.semester}</TableCell>
                    <TableCell className="text-[#4778AD]">{formatDate(assignment.assignment_date)}</TableCell>
                    <TableCell><StatusBadge tone={assignment.status === "active" ? "success" : assignment.status === "completed" ? "info" : "muted"}>{assignment.status || "active"}</StatusBadge></TableCell>
                    <TableCell><div className="flex justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => { setEditingAssignment(assignment); setAssignmentDialog(true); }} disabled={assignment.status && assignment.status !== "active"}><Edit3 /> Edit</Button>{(!assignment.status || assignment.status === "active") && <Button variant="ghost" size="icon" onClick={() => setRemoveAssignment(assignment)} aria-label="End assignment" className="text-[#b23a52]"><Trash2 /></Button>}</div></TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
            <div className="grid gap-3 md:hidden">{assignments.map((assignment) => (
              <div key={assignment.id || `${assignment.code}-${assignment.batch}-${assignment.semester}`} className="rounded-xl border border-[#D6E1EE] p-4">
                <div className="flex items-start justify-between gap-2"><div><div className="font-medium text-[#102F59]">{assignment.name}</div><div className="font-mono text-xs text-[#4778AD]">{assignment.code}</div></div><StatusBadge tone={assignment.status === "active" ? "success" : "muted"}>{assignment.status || "active"}</StatusBadge></div>
                <div className="mt-2 text-xs text-[#4778AD]">Batch {assignment.batch} · Semester {assignment.semester} · {formatDate(assignment.assignment_date)}</div>
                <div className="mt-3 flex gap-2"><Button variant="outline" size="sm" onClick={() => { setEditingAssignment(assignment); setAssignmentDialog(true); }} disabled={assignment.status && assignment.status !== "active"}><Edit3 /> Edit</Button>{(!assignment.status || assignment.status === "active") && <Button variant="outline" size="sm" onClick={() => setRemoveAssignment(assignment)} className="text-[#b23a52]"><Trash2 /> End assignment</Button>}</div>
              </div>
            ))}</div>
          </>
        )}
      </Panel>

      <AssignmentDialog open={assignmentDialog} onOpenChange={(open) => { setAssignmentDialog(open); if (!open) setEditingAssignment(null); }} meta={meta} assignment={editingAssignment} busy={busy} onSave={saveAssignment} />

      <AlertDialog open={!!statusAction} onOpenChange={(open) => !open && setStatusAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{statusAction && actionCopy[statusAction].title}</AlertDialogTitle><AlertDialogDescription>{statusAction && actionCopy[statusAction].description}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={changeStatus} disabled={busy} className={statusAction === "suspended" ? "bg-[#b23a52] hover:bg-[#9a3146]" : "bg-[#102F59] hover:bg-[#0d2544]"}>{busy && <Loader2 className="animate-spin" />}{statusAction && actionCopy[statusAction].button}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!removeAssignment} onOpenChange={(open) => !open && setRemoveAssignment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>End subject assignment?</AlertDialogTitle><AlertDialogDescription>This ends {removeAssignment?.name} for batch {removeAssignment?.batch}, semester {removeAssignment?.semester}. The assignment remains in the faculty history.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={deleteAssignment} disabled={busy} className="bg-[#b23a52] hover:bg-[#9a3146]">{busy && <Loader2 className="animate-spin" />}End assignment</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

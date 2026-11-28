import React, { useEffect, useState } from "react";
import { Users, UserCheck, Presentation, UserCog, GraduationCap, Layers, ClipboardCheck, BookMarked, CalendarRange, Megaphone } from "lucide-react";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Spinner, EmptyState } from "@/components/common/States";
import { PageHeader, StatCard, Panel, QuickLinks, IllustrativeNote } from "@/components/common/DashboardBits";

export function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get("/admin/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
  }, []);
  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading dashboard" />;
  const s = data.stats;
  return (
    <div data-testid="admin-dashboard">
      <PageHeader eyebrow="Administration" title="Platform overview" subtitle={`Signed in as ${user.full_name}`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard testId="stat-pending-registrations" label="Pending registrations" value={s.pending_registrations} icon={UserCheck} accent />
        <StatCard testId="stat-total-students" label="Total students" value={s.total_students} icon={Users} />
        <StatCard testId="stat-faculty" label="Faculty accounts" value={s.faculty_accounts} icon={Presentation} />
        <StatCard testId="stat-representatives" label="Student representatives" value={s.representative_accounts} icon={UserCog} />
        <StatCard testId="stat-programmes" label="Programmes" value={s.programmes} icon={GraduationCap} />
        <StatCard testId="stat-batches" label="Batches" value={s.batches} icon={Layers} />
      </div>
      <Panel title="Quick actions" className="mt-6">
        <QuickLinks links={[
          { to: "/admin/student-registrations", label: "Review student registrations", icon: ClipboardCheck },
          { to: "/admin/subjects", label: "Subjects", icon: BookMarked },
          { to: "/admin/academic-calendar", label: "Academic Calendar", icon: CalendarRange },
          { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
        ]} />
      </Panel>
      <IllustrativeNote />
    </div>
  );
}

export function FacultyDashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get("/faculty/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
  }, []);
  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading dashboard" />;
  return (
    <div data-testid="faculty-dashboard">
      <PageHeader eyebrow="Teaching Workspace" title={`Welcome, ${data.welcome}`} subtitle={data.designation} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard testId="stat-assigned-subjects" label="Assigned subjects" value={data.assigned_subjects.length} icon={BookMarked} accent />
        <StatCard testId="stat-appointments" label="Pending appointments" value={data.pending_appointments} icon={CalendarRange} hint="Illustrative" />
        <StatCard testId="stat-syllabus-coverage" label="Syllabus coverage" value="—" icon={ClipboardCheck} hint="Coming soon" />
      </div>
      <Panel title="Assigned subjects" className="mt-6" testId="faculty-subjects-panel">
        {data.assigned_subjects.length === 0 ? <p className="text-sm text-[#4778AD]">No subjects assigned yet.</p> : (
          <div className="divide-y divide-[#D6E1EE]">
            {data.assigned_subjects.map((s) => (
              <div key={s.code} className="flex items-center justify-between py-3" data-testid={`assigned-subject-${s.code}`}>
                <div><div className="text-sm font-medium text-[#102F59]">{s.name}</div><div className="font-mono text-xs text-[#4778AD]">{s.code} · Semester {s.semester} · Batch {s.batch}</div></div>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <IllustrativeNote />
    </div>
  );
}

export function RepresentativeDashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get("/representative/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
  }, []);
  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading dashboard" />;
  return (
    <div data-testid="representative-dashboard">
      <PageHeader eyebrow="Batch Representative" title={`Welcome, ${data.welcome}`} subtitle={`Batch ${data.batch} · Semester ${data.semester}`} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard testId="stat-batch" label="Batch" value={data.batch} icon={Layers} accent />
        <StatCard testId="stat-queries" label="Open student queries" value="0" icon={Users} hint="Illustrative" />
        <StatCard testId="stat-batch-announcements" label="Announcements" value={data.announcements.length} icon={Megaphone} />
      </div>
      <Panel title="Recent announcements" className="mt-6" testId="rep-announcements-panel">
        <ul className="space-y-3">
          {data.announcements.map((a) => (
            <li key={a.id} className="flex gap-3"><Megaphone className="mt-0.5 h-4 w-4 text-[#C99A35]" /><div><div className="text-sm font-medium text-[#102F59]">{a.title}</div><div className="text-xs text-[#4778AD]">{a.tag} · {a.date}</div></div></li>
          ))}
        </ul>
      </Panel>
      <IllustrativeNote />
    </div>
  );
}

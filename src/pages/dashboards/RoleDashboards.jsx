import React, { useEffect, useState } from "react";
import { Users, UserCheck, Presentation, UserCog, GraduationCap, Layers, ClipboardCheck, BookMarked, CalendarRange, Megaphone, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Spinner, EmptyState } from "@/components/common/States";
import { PageHeader, StatCard, Panel, QuickLinks, IllustrativeNote } from "@/components/common/DashboardBits";

export function AdminDashboard() {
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
      <PageHeader eyebrow="Administration" title="Platform overview" subtitle="Current accounts and academic setup." />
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
      {data.illustrative && <IllustrativeNote>Dashboard figures are illustrative sample data in this demo workspace.</IllustrativeNote>}
    </div>
  );
}

export function FacultyDashboard() {
  const { demo } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [lectures, setLectures] = useState([]);
  const [lectureError, setLectureError] = useState("");
  useEffect(() => {
    api.get("/faculty/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
    api.get("/lectures", { params: { page_size: 5, status_filter: "scheduled", date_from: new Date().toISOString().slice(0, 10) } })
      .then(({ data: d }) => setLectures((d.lectures || []).filter((row) =>
        row.status !== "cancelled" && row.scheduled_date >= new Date().toISOString().slice(0, 10))))
      .catch((e) => setLectureError(errText(e, "Unable to load your lecture schedule.")));
  }, []);
  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading dashboard" />;
  const assignments = data.assigned_subjects || [];
  return (
    <div data-testid="faculty-dashboard">
      <PageHeader eyebrow="Teaching Workspace" title={`Welcome, ${data.welcome || "Faculty"}`}
        subtitle={[data.faculty_id, data.designation, data.department, data.status].filter(Boolean).join(" · ")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard testId="stat-assigned-subjects" label="Active assigned subjects" value={assignments.length} icon={BookMarked} accent />
        <StatCard testId="stat-upcoming-lectures" label="Upcoming lectures shown" value={lectures.length} icon={CalendarRange} hint="Next 5" />
      </div>
      <Panel title="Assigned subjects" className="mt-6" testId="faculty-subjects-panel">
        {assignments.length === 0 ? <p className="text-sm text-[#4778AD]">No active subjects are assigned to this account.</p> : (
          <div className="divide-y divide-[#D6E1EE]">
            {assignments.map((s) => {
              const subject = s.subject || s;
              const programme = typeof s.programme === "object" ? s.programme?.name : s.programme;
              const batch = typeof s.batch === "object" ? s.batch?.name : s.batch;
              const semester = typeof s.semester === "object" ? s.semester?.name : s.semester;
              const content = (
                <>
                  <div>
                    <div className="text-sm font-medium text-[#102F59]">{subject.name}</div>
                    <div className="font-mono text-xs text-[#4778AD]">
                      {subject.code} · {programme || "Programme unavailable"} · {batch || "Batch unavailable"} · {semester || "Semester unavailable"} · {s.credits ?? subject.credits ?? "—"} credits
                    </div>
                    {s.assignment?.effective_from && (
                      <div className="mt-1 text-xs text-[#64788f]">
                        Effective {s.assignment.effective_from}{s.assignment.effective_to ? ` to ${s.assignment.effective_to}` : ""}
                      </div>
                    )}
                  </div>
                  <span className="text-xs font-medium text-[#4778AD]">
                    {s.allocation_id ? "Open workspace" : "Demo record"}
                  </span>
                </>
              );
              return s.allocation_id ? (
                <Link key={s.allocation_id} to={`/faculty/assigned-subjects?allocation_id=${encodeURIComponent(s.allocation_id)}`}
                  className="flex items-center justify-between py-3" data-testid={`assigned-subject-${subject.code}`}>
                  {content}
                </Link>
              ) : (
                <div key={subject.code} className="flex items-center justify-between py-3" data-testid={`assigned-subject-${subject.code}`}>
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Upcoming lectures">
          {lectureError ? <p role="alert" className="text-sm text-red-800">{lectureError}</p>
            : lectures.length ? <ul className="divide-y divide-[#D6E1EE]">
              {lectures.map((lecture) => (
                <li key={lecture.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-medium text-[#102F59]">
                    {lecture.subject_name} · {lecture.scheduled_date}
                  </p>
                  <p className="mt-1 text-xs text-[#4778AD]">
                    {lecture.batch_name} · Semester {lecture.semester_number} · {lecture.start_time}–{lecture.end_time} · {lecture.venue || lecture.meeting_url || lecture.delivery_mode}
                  </p>
                </li>
              ))}
            </ul>
            : <p className="text-sm text-[#4778AD]">No upcoming lectures are scheduled for your assignments.</p>}
        </Panel>
        <Panel title="Quick access">
          <QuickLinks links={[
            { to: "/faculty/assigned-subjects", label: "My Subjects", icon: BookMarked },
            { to: "/faculty/syllabus-coverage", label: "Published Syllabus", icon: ClipboardCheck },
            { to: "/faculty/lecture-schedule", label: "Lecture Schedule", icon: CalendarRange },
            { to: "/faculty/learning-resources", label: "Learning Resources", icon: Presentation },
            { to: "/faculty/question-papers", label: "Question Papers", icon: FileText },
            { to: "/faculty/my-profile", label: "My Profile", icon: UserCog },
          ]} />
        </Panel>
      </div>
      <IllustrativeNote>{demo
        ? "Demo workspace values come from the configured demo adapter. Real assignments and schedules require a configured backend."
        : "Assignments and schedules are scoped to this faculty account. Appointment and topic-completion data are not connected."}</IllustrativeNote>
    </div>
  );
}

export function RepresentativeDashboard() {
  const { demo } = useAuth();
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
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <StatCard testId="stat-batch" label="Batch" value={data.batch} icon={Layers} accent />
        <StatCard testId="stat-queries" label="Open student queries" value="—" icon={Users} hint="Not connected" />
      </div>
      <Panel title="Illustrative announcements" className="mt-6" testId="rep-announcements-panel">
        <ul className="space-y-3">
          {data.announcements.map((a) => (
            <li key={a.id} className="flex gap-3"><Megaphone className="mt-0.5 h-4 w-4 text-[#C99A35]" /><div><div className="text-sm font-medium text-[#102F59]">{a.title}</div><div className="text-xs text-[#4778AD]">{a.tag} · {a.date}</div></div></li>
          ))}
        </ul>
      </Panel>
      <IllustrativeNote>{demo
        ? "Representative profile information is illustrative sample data in this demo workspace. Announcements are illustrative; student-query counts are not connected."
        : "Batch and semester details come from the representative profile. Announcements are illustrative; student-query counts are not connected."}</IllustrativeNote>
    </div>
  );
}

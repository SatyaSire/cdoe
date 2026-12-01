import React, { useEffect, useState } from "react";
import { BookOpen, Award, ListChecks, Library, FileText, User } from "lucide-react";
import { Link } from "react-router-dom";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Spinner, EmptyState } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader, StatCard, Panel, QuickLinks, IllustrativeNote } from "@/components/common/DashboardBits";

export default function StudentDashboard() {
  const { user, demo } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [lectures, setLectures] = useState([]);
  const [lectureError, setLectureError] = useState("");

  useEffect(() => {
    api.get("/student/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
    api.get("/lectures", { params: { page_size: 5, status_filter: "scheduled", date_from: new Date().toISOString().slice(0, 10) } })
      .then(({ data: d }) => setLectures((d.lectures || []).filter((row) =>
        row.status !== "cancelled" && row.scheduled_date >= new Date().toISOString().slice(0, 10))))
      .catch((e) => setLectureError(errText(e, "Unable to load your lecture schedule.")));
  }, []);

  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading your dashboard" />;

  return (
    <div data-testid="student-dashboard">
      <PageHeader eyebrow={data.programme || "Student Portal"}
        title={`Welcome, ${user?.full_name?.split(" ")[0] || data.welcome || "Student"}`}
        subtitle={`Semester ${data.semester || "—"} · Batch ${data.batch || "—"}`}
        actions={<StatusBadge tone="success" testId="student-status-badge">{data.status || "Status unavailable"}</StatusBadge>} />
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <StatCard testId="stat-subjects" label="Enrolled subjects" value={data.subject_count} icon={BookOpen} accent />
        <StatCard testId="stat-credits" label="Total credits" value={data.total_credits} icon={Award} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Enrolled subjects" testId="student-subjects-panel">
          {Array.isArray(data.enrolled_subjects) && data.enrolled_subjects.length ? <div className="divide-y divide-[#D6E1EE]">
            {data.enrolled_subjects.map((s) => (
              <div key={s.code} className="flex items-center justify-between gap-3 py-3" data-testid={`enrolled-subject-${s.code}`}>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#102F59]">{s.name}</div>
                  <div className="font-mono text-xs text-[#4778AD]">{s.code} · {s.elective ? "Elective" : "Compulsory"}</div>
                </div>
                <span className="rounded-full bg-[#DCE7F4] px-2.5 py-0.5 text-xs font-semibold text-[#102F59]">{s.credits} cr</span>
              </div>
            ))}
          </div> : <p className="text-sm text-[#4778AD]">No enrolled subjects are recorded for this account.</p>}
          <Link to="/student/my-subjects" className="mt-4 inline-flex text-sm font-medium text-[#4778AD]">
            Open subject workspace
          </Link>
        </Panel>
        <div className="space-y-6">
          <Panel title="Upcoming lectures">
            {lectureError ? <p role="alert" className="text-sm text-red-800">{lectureError}</p>
              : lectures.length ? <ul className="divide-y divide-[#D6E1EE]">
                {lectures.map((lecture) => (
                  <li key={lecture.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-medium text-[#102F59]">
                      {lecture.subject_name} · {lecture.scheduled_date}
                    </p>
                    <p className="mt-1 text-xs text-[#4778AD]">
                      {lecture.start_time}–{lecture.end_time} · {lecture.faculty_name || "Faculty not listed"} · {lecture.venue || lecture.meeting_url || lecture.delivery_mode}
                    </p>
                  </li>
                ))}
              </ul>
              : <p className="text-sm text-[#4778AD]">No upcoming lectures are scheduled for your enrolled subjects.</p>}
            <Link to="/student/lecture-schedule" className="mt-4 inline-flex text-sm font-medium text-[#4778AD]">
              View full schedule
            </Link>
          </Panel>
          <Panel title="Quick access">
            <QuickLinks links={[
              { to: "/student/syllabus-tracker", label: "Syllabus Tracker", icon: ListChecks },
              { to: "/student/learning-resources", label: "Learning Resources", icon: Library },
              { to: "/student/question-papers", label: "Question Papers", icon: FileText },
              { to: "/student/my-profile", label: "My Profile", icon: User },
            ]} />
          </Panel>
        </div>
      </div>
      <IllustrativeNote>{demo
        ? "Demo workspace values come from the configured demo adapter. Real academic records require a configured backend; syllabus progress has no connected data source."
        : "Enrollment values come from your account snapshot. Syllabus progress and live announcements are not connected."}</IllustrativeNote>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { BookOpen, Award, CalendarDays, Megaphone, ListChecks, Library, FileText, MapPin } from "lucide-react";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Spinner, EmptyState } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader, StatCard, Panel, QuickLinks, IllustrativeNote } from "@/components/common/DashboardBits";

export default function StudentDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/student/dashboard").then(({ data: d }) => setData(d)).catch((e) => setErr(errText(e)));
  }, []);

  if (err) return <EmptyState title="Unable to load dashboard" description={err} />;
  if (!data) return <Spinner label="Loading your dashboard" />;

  return (
    <div data-testid="student-dashboard">
      <PageHeader eyebrow={data.programme} title={`Welcome, ${user.full_name.split(" ")[0]}`}
        subtitle={`Semester ${data.semester} · Batch ${data.batch}`}
        actions={<StatusBadge tone="success" testId="student-status-badge">Approved</StatusBadge>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard testId="stat-subjects" label="Enrolled subjects" value={data.subject_count} icon={BookOpen} accent />
        <StatCard testId="stat-credits" label="Total credits" value={data.total_credits} icon={Award} />
        <StatCard testId="stat-syllabus" label="Syllabus progress" value={`${data.syllabus_progress}%`} icon={ListChecks} hint="Illustrative" />
        <StatCard testId="stat-next-lecture" label="Next lecture" value="—" icon={CalendarDays} hint="Schedule coming soon" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Enrolled subjects" testId="student-subjects-panel">
          <div className="divide-y divide-[#D6E1EE]">
            {data.enrolled_subjects.map((s) => (
              <div key={s.code} className="flex items-center justify-between gap-3 py-3" data-testid={`enrolled-subject-${s.code}`}>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#102F59]">{s.name}</div>
                  <div className="font-mono text-xs text-[#4778AD]">{s.code} · {s.elective ? "Elective" : "Compulsory"}</div>
                </div>
                <span className="rounded-full bg-[#DCE7F4] px-2.5 py-0.5 text-xs font-semibold text-[#102F59]">{s.credits} cr</span>
              </div>
            ))}
          </div>
        </Panel>
        <div className="space-y-6">
          <Panel title="Announcements" testId="student-announcements-panel">
            <ul className="space-y-3">
              {data.announcements.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#C99A35]" />
                  <div><div className="text-sm font-medium text-[#102F59]">{a.title}</div><div className="text-xs text-[#4778AD]">{a.tag} · {a.date}</div></div>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Quick access">
            <QuickLinks links={[
              { to: "/student/syllabus-tracker", label: "Syllabus Tracker", icon: ListChecks },
              { to: "/student/digital-library", label: "Digital Library", icon: Library },
              { to: "/student/question-papers", label: "Question Papers", icon: FileText },
              { to: "/student/pcp-centre-allocation", label: "PCP Centre", icon: MapPin },
            ]} />
          </Panel>
        </div>
      </div>
      <IllustrativeNote />
    </div>
  );
}

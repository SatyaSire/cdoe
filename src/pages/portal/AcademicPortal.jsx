import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader, Panel } from "@/components/common/DashboardBits";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const TABS = [
  { id: "syllabus", label: "Syllabus" },
  { id: "resources", label: "Learning resources" },
  { id: "papers", label: "Question papers" },
  { id: "lectures", label: "Lecture schedule" },
];

function formatValue(value) {
  if (!value) return "Not available";
  return value;
}

function TreeNodes({ nodes, level = 0 }) {
  if (!nodes?.length) return null;
  const childKey = level === 0 ? "chapters" : level === 1 ? "topics" : "subtopics";
  return (
    <ul className={level ? "mt-2 space-y-2 border-l border-[#D6E1EE] pl-4" : "space-y-3"}>
      {nodes.map((node) => (
        <li key={node.id || node.title}>
          <p className="font-medium text-[#102F59]">{node.title}</p>
          {node.description && <p className="mt-1 text-sm text-[#64788f]">{node.description}</p>}
          {node.learning_objectives?.length > 0 && (
            <p className="mt-1 text-xs text-[#64788f]">
              Learning objectives: {node.learning_objectives.join(", ")}
            </p>
          )}
          {node.estimated_teaching_hours != null && (
            <p className="mt-1 text-xs text-[#64788f]">
              {node.estimated_teaching_hours} teaching hours
            </p>
          )}
          <TreeNodes nodes={node[childKey]} level={level + 1} />
        </li>
      ))}
    </ul>
  );
}

function RecordList({ rows, emptyMessage, renderRow }) {
  if (!rows.length) {
    return <p className="text-sm text-[#64788f]">{emptyMessage}</p>;
  }
  return (
    <ul className="divide-y divide-[#E3EAF2]">
      {rows.map((row) => (
        <li key={row.id} className="py-3 first:pt-0 last:pb-0">
          {renderRow(row)}
        </li>
      ))}
    </ul>
  );
}

export default function AcademicPortal({ initialTab = "subjects" }) {
  const { activeRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [subjects, setSubjects] = useState([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState("");
  const [content, setContent] = useState([]);
  const [contentPage, setContentPage] = useState(1);
  const [contentPagination, setContentPagination] = useState(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState("");
  const [tab, setTab] = useState(initialTab === "subjects" ? "" : initialTab);
  const allocationId = searchParams.get("allocation_id") || "";
  const subject = useMemo(
    () => subjects.find((item) => item.allocation_id === allocationId),
    [subjects, allocationId],
  );

  async function downloadFile(path, fallbackName) {
    try {
      const { data, headers } = await api.get(path, { responseType: "blob" });
      const url = window.URL.createObjectURL(data);
      const link = document.createElement("a");
      const disposition = headers["content-disposition"] || "";
      const serverName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      link.href = url;
      link.download = serverName || fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setContentError(errText(error, "Unable to download this file."));
    }
  }

  useEffect(() => {
    let active = true;
    api.get("/portal/subjects")
      .then(({ data }) => {
        if (active) setSubjects(data.subjects || []);
      })
      .catch((error) => {
        if (active) setSubjectsError(errText(error, "Unable to load your academic subjects."));
      })
      .finally(() => {
        if (active) setSubjectsLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!allocationId) {
      const firstOffering = subjects.find((item) => item.allocation_id);
      if (firstOffering) {
        setSearchParams({ allocation_id: firstOffering.allocation_id }, { replace: true });
      }
    }
  }, [allocationId, subjects, setSearchParams]);

  useEffect(() => {
    if (!allocationId || !tab) {
      setContent([]);
      setContentPagination(null);
      setContentError("");
      return;
    }
    let active = true;
    setContentLoading(true);
    setContentError("");
    const request = tab === "syllabus"
      ? api.get("/portal/syllabuses", { params: { allocation_id: allocationId } }).then(({ data }) => ({
        rows: data.syllabuses || [],
        pagination: null,
      }))
      : tab === "resources"
        ? api.get("/learning-resources", { params: { allocation_id: allocationId, page: contentPage, page_size: 20 } }).then(({ data }) => ({
          rows: data.resources || [], pagination: data.pagination,
        }))
        : tab === "papers"
          ? api.get("/question-papers", { params: { allocation_id: allocationId, page: contentPage, page_size: 20 } }).then(({ data }) => ({
            rows: data.question_papers || [], pagination: data.pagination,
          }))
          : api.get("/lectures", { params: { allocation_id: allocationId, page: contentPage, page_size: 20 } }).then(({ data }) => ({
            rows: data.lectures || [], pagination: data.pagination,
          }));
    request
      .then(({ rows, pagination }) => {
        if (active) {
          setContent(rows);
          setContentPagination(pagination || null);
        }
      })
      .catch((error) => {
        if (active) setContentError(errText(error, "Unable to load this subject workspace."));
      })
      .finally(() => { if (active) setContentLoading(false); });
    return () => { active = false; };
  }, [allocationId, tab, contentPage]);

  function chooseSubject(id) {
    setSearchParams(id ? { allocation_id: id } : {});
    setContentPage(1);
    setTab(initialTab === "subjects" ? "" : initialTab);
  }

  function chooseTab(nextTab) {
    setContentPage(1);
    setTab(nextTab);
  }

  const pageTitle = activeRole === "faculty" ? "My Teaching" : "My Subjects";
  const workspaceTitle = tab ? TABS.find((item) => item.id === tab)?.label : "Subject overview";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={activeRole === "faculty" ? "Faculty portal" : "Student portal"}
        title={pageTitle}
        subtitle="Academic records are loaded from your authenticated enrollment or active teaching assignments."
      />
      {subjectsError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {subjectsError}
        </p>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,2fr)]">
        <Panel title={activeRole === "faculty" ? "Assigned subjects" : "Enrolled subjects"}>
          {subjectsLoading ? (
            <p className="text-sm text-[#64788f]">Loading subjects…</p>
          ) : subjects.length ? (
            <ul className="space-y-2">
              {subjects.map((item) => {
                const selected = item.allocation_id && item.allocation_id === allocationId;
                return (
                  <li key={`${item.subject.code}-${item.allocation_id || "snapshot"}`}>
                    <button
                      type="button"
                      disabled={!item.allocation_id}
                      onClick={() => chooseSubject(item.allocation_id)}
                      className={`w-full rounded-lg border px-3 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${
                        selected ? "border-[#4778AD] bg-[#F4F8FC]" : "border-[#D6E1EE] hover:bg-[#F4F8FC]"
                      }`}
                    >
                      <span className="block font-semibold text-[#102F59]">{item.subject.name}</span>
                      <span className="mt-1 block text-xs text-[#64788f]">
                        {item.subject.code} · {item.credits ?? "—"} credits
                      </span>
                      <span className="mt-1 block text-xs text-[#64788f]">
                        {formatValue(item.programme.name || item.programme.code)} · {formatValue(item.batch.name || item.batch.code)} · {formatValue(item.semester.name || item.semester.number)}
                      </span>
                      {!item.allocation_id && (
                        <span className="mt-2 block text-xs text-amber-800">
                          Historical enrollment snapshot; no active offering is available.
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-[#64788f]">
              {activeRole === "faculty"
                ? "There are no active subject assignments for this account."
                : "No enrolled subjects were found in your academic record."}
            </p>
          )}
        </Panel>

        <Panel title={subject ? `${subject.subject.name} · ${workspaceTitle}` : workspaceTitle}>
          {!subject ? (
            <p className="text-sm text-[#64788f]">
              Select an offering with an active allocation to view its academic workspace.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Subject workspace">
                {TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => chooseTab(item.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                      tab === item.id ? "border-[#102F59] bg-[#102F59] text-white" : "border-[#D6E1EE] text-[#102F59]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {contentError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {contentError}
                </p>
              )}
              {contentLoading ? (
                <p className="text-sm text-[#64788f]">Loading {workspaceTitle.toLowerCase()}…</p>
              ) : tab === "syllabus" ? (
                <RecordList
                  rows={content}
                  emptyMessage="No published syllabus is available for this offering."
                  renderRow={(row) => (
                    <>
                      <p className="font-medium text-[#102F59]">{row.title} · Version {row.version}</p>
                      <TreeNodes nodes={row.units} />
                    </>
                  )}
                />
              ) : tab === "resources" ? (
                <RecordList
                  rows={content}
                  emptyMessage="No published learning resources are available for this offering."
                  renderRow={(row) => (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#102F59]">{row.title}</p>
                        <p className="text-xs text-[#64788f]">{row.resource_type} · {row.status}</p>
                      </div>
                      {row.link_url && (
                        <a href={row.link_url} target="_blank" rel="noreferrer" className="text-sm font-medium text-[#4778AD]">
                          Open resource
                        </a>
                      )}
                      {!row.link_url && (
                        <button
                          type="button"
                          onClick={() => downloadFile(`/learning-resources/${row.id}/download`, row.file_name || "learning-resource")}
                          className="text-sm font-medium text-[#4778AD]"
                        >
                          Download
                        </button>
                      )}
                    </div>
                  )}
                />
              ) : tab === "papers" ? (
                <RecordList
                  rows={content}
                  emptyMessage="No published question papers are available for this offering."
                  renderRow={(row) => (
                    <div>
                      <p className="font-medium text-[#102F59]">{row.title}</p>
                      <p className="text-xs text-[#64788f]">
                        {row.exam_type} · {formatValue(row.exam_date)} · {row.maximum_marks ?? "—"} marks
                      </p>
                      <button
                        type="button"
                        onClick={() => downloadFile(`/question-papers/${row.id}/download`, row.file_name || "question-paper")}
                        className="mt-2 text-sm font-medium text-[#4778AD]"
                      >
                        Download paper
                      </button>
                    </div>
                  )}
                />
              ) : (
                <RecordList
                  rows={content}
                  emptyMessage="No lectures have been scheduled for this offering."
                  renderRow={(row) => (
                    <div>
                      <p className="font-medium text-[#102F59]">
                        {row.scheduled_date} · {row.start_time}–{row.end_time}
                      </p>
                      <p className="text-xs text-[#64788f]">
                        {row.delivery_mode} · {row.venue || row.meeting_url || "Location not specified"} · {row.status}
                      </p>
                    </div>
                  )}
                />
              )}
              {contentPagination?.pages > 1 && (
                <div className="flex items-center justify-between border-t border-[#E3EAF2] pt-3">
                  <p className="text-xs text-[#64788f]">
                    Page {contentPagination.page} of {contentPagination.pages}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={contentPagination.page <= 1 || contentLoading}
                      onClick={() => setContentPage((page) => page - 1)}
                      className="rounded border border-[#D6E1EE] px-3 py-1 text-xs disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={contentPagination.page >= contentPagination.pages || contentLoading}
                      onClick={() => setContentPage((page) => page + 1)}
                      className="rounded border border-[#D6E1EE] px-3 py-1 text-xs disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, FilterX, GraduationCap, Plus, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader } from "@/components/common/DashboardBits";
import { Spinner, EmptyState } from "@/components/common/States";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const initialFilters = { search: "", designation: "", department: "", status_filter: "" };
const selectClass = "h-10 rounded-xl border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";
const statusTone = { active: "success", inactive: "muted", suspended: "danger" };
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "—";

export default function FacultyManagement() {
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/admin/faculty/meta").then(({ data: result }) => setMeta(result)).catch((e) => toast.error(errText(e)));
  }, []);

  const load = useCallback(() => {
    setData(null);
    api.get("/admin/faculty", { params: { ...applied, page, page_size: 10 } })
      .then(({ data: result }) => setData(result))
      .catch((e) => { toast.error(errText(e)); setData({ faculty: [], pagination: { page: 1, pages: 1, total: 0 } }); });
  }, [applied, page]);

  useEffect(load, [load]);

  const apply = (e) => {
    e?.preventDefault();
    setPage(1);
    setApplied(filters);
  };

  const clear = () => {
    setFilters(initialFilters);
    setApplied(initialFilters);
    setPage(1);
  };

  const rows = data?.faculty || [];
  return (
    <div>
      <PageHeader eyebrow="User Management" title="Faculty management" subtitle="Manage faculty profiles, account access and academic assignments."
        actions={<Button onClick={() => navigate("/admin/faculty-management/new")} className="h-10 rounded-xl bg-[#102F59] hover:bg-[#0d2544]"><Plus /> Add faculty</Button>} />

      <form onSubmit={apply} className="mb-5 rounded-2xl border border-[#D6E1EE] bg-white p-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(220px,1fr)_repeat(3,minmax(150px,0.55fr))_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-[#4778AD]" />
            <Input value={filters.search} onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))} placeholder="Search name, email or faculty ID" className="h-10 rounded-xl border-[#D6E1EE] pl-9" />
          </div>
          <select aria-label="Designation" value={filters.designation} onChange={(e) => setFilters((f) => ({ ...f, designation: e.target.value }))} className={selectClass}>
            <option value="">All designations</option>
            {(meta?.designations || []).map((v) => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Department" value={filters.department} onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))} className={selectClass}>
            <option value="">All departments</option>
            {(meta?.departments || []).map((v) => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Account status" value={filters.status_filter} onChange={(e) => setFilters((f) => ({ ...f, status_filter: e.target.value }))} className={selectClass}>
            <option value="">All statuses</option>
            <option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option>
          </select>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 rounded-xl bg-[#4778AD] hover:bg-[#3d6998]">Apply</Button>
            <Button type="button" variant="outline" onClick={clear} aria-label="Clear filters" className="h-10 rounded-xl border-[#D6E1EE]"><FilterX /></Button>
          </div>
        </div>
      </form>

      {!data ? <Spinner label="Loading faculty" /> : rows.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No faculty found" description="No faculty accounts match the current filters."
          action={<Button variant="outline" onClick={clear}>Clear filters</Button>} />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-[#D6E1EE] bg-white xl:block">
            <Table>
              <TableHeader className="bg-[#F4F8FC]">
                <TableRow>
                  <TableHead className="px-4">Faculty</TableHead><TableHead>Contact</TableHead>
                  <TableHead>Designation / Department</TableHead><TableHead>Assignments</TableHead>
                  <TableHead>Status</TableHead><TableHead>Date added</TableHead><TableHead className="pr-4 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((faculty) => {
                  const profile = faculty.faculty_profile || {};
                  const assignments = profile.assignments || profile.assigned_subjects || [];
                  return (
                    <TableRow key={faculty.id}>
                      <TableCell className="px-4">
                        <button onClick={() => navigate(`/admin/faculty-management/${faculty.id}`)} className="text-left font-semibold text-[#102F59] hover:underline">{faculty.full_name}</button>
                        <div className="mt-0.5 font-mono text-xs text-[#4778AD]">{profile.faculty_id || faculty.reference_number || "—"}</div>
                      </TableCell>
                      <TableCell><div className="max-w-52 truncate text-[#172B45]">{faculty.email}</div><div className="text-xs text-[#4778AD]">{faculty.mobile ? `${faculty.country_code} ${faculty.mobile}` : "—"}</div></TableCell>
                      <TableCell><div className="text-[#172B45]">{profile.designation || "—"}</div><div className="text-xs text-[#4778AD]">{profile.department || "—"}</div></TableCell>
                      <TableCell><div className="text-[#172B45]">{assignments.length} subject{assignments.length === 1 ? "" : "s"}</div><div className="text-xs text-[#4778AD]">{new Set(assignments.map((a) => a.batch)).size} batch{new Set(assignments.map((a) => a.batch)).size === 1 ? "" : "es"}</div></TableCell>
                      <TableCell><StatusBadge tone={statusTone[faculty.account_status]}>{faculty.account_status}</StatusBadge></TableCell>
                      <TableCell className="text-[#4778AD]">{formatDate(faculty.created_at)}</TableCell>
                      <TableCell className="pr-4 text-right"><Button variant="ghost" size="sm" onClick={() => navigate(`/admin/faculty-management/${faculty.id}`)} className="text-[#102F59]"><Eye /> View</Button></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-3 xl:hidden">
            {rows.map((faculty) => {
              const profile = faculty.faculty_profile || {};
              const assignments = profile.assignments || profile.assigned_subjects || [];
              return (
                <button key={faculty.id} onClick={() => navigate(`/admin/faculty-management/${faculty.id}`)} className="rounded-2xl border border-[#D6E1EE] bg-white p-4 text-left">
                  <div className="flex items-start justify-between gap-3"><div><div className="font-semibold text-[#102F59]">{faculty.full_name}</div><div className="font-mono text-xs text-[#4778AD]">{profile.faculty_id || "—"}</div></div><StatusBadge tone={statusTone[faculty.account_status]}>{faculty.account_status}</StatusBadge></div>
                  <div className="mt-3 text-sm text-[#172B45]">{profile.designation || "—"} · {profile.department || "—"}</div>
                  <div className="mt-1 truncate text-xs text-[#4778AD]">{faculty.email} · {assignments.length} assignments</div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-sm text-[#4778AD]">{data.pagination.total} faculty member{data.pagination.total === 1 ? "" : "s"}</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="border-[#D6E1EE]"><ChevronLeft /></Button>
              <span className="text-sm text-[#172B45]">Page {page} of {data.pagination.pages}</span>
              <Button variant="outline" size="icon" disabled={page >= data.pagination.pages} onClick={() => setPage((p) => p + 1)} className="border-[#D6E1EE]"><ChevronRight /></Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

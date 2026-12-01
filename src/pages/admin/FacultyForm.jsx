import React, { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const EMPTY = {
  personal: { full_name: "", email: "", mobile: "", country_code: "+91" },
  professional: {
    faculty_id: "", designation: "", department: "", qualification: "",
    specialization: "", professional_experience: "", description: "",
  },
  account: {
    status: "inactive", role: "faculty",
    permissions: ["view_assigned_subjects"],
  },
};

const PERMISSION_LABELS = {
  view_assigned_subjects: "View assigned subjects",
  manage_syllabus_progress: "Manage syllabus progress",
  manage_lecture_schedule: "Manage lecture schedule",
  upload_study_materials: "Upload study materials",
  manage_appointments: "Manage appointments",
  communicate_with_students: "Communicate with students",
};

function Field({ label, error, children, optional = false }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[#172B45]">{label} {optional && <span className="font-normal text-[#4778AD]">(optional)</span>}</Label>
      {children}
      {error && <p className="text-xs text-[#b23a52]">{error}</p>}
    </div>
  );
}

const controlClass = "h-10 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]";
const selectClass = "h-10 w-full rounded-md border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] outline-none focus:ring-1 focus:ring-[#4778AD]";

export default function FacultyForm({ initial, meta, errors = {}, busy, onSubmit, submitLabel = "Save faculty", lockStatus = false }) {
  const [form, setForm] = useState(initial || EMPTY);

  useEffect(() => {
    if (initial) setForm(initial);
  }, [initial]);

  const set = (section, key, value) => setForm((f) => ({
    ...f, [section]: { ...f[section], [key]: value },
  }));

  const togglePermission = (permission) => {
    const selected = form.account.permissions || [];
    set("account", "permissions", selected.includes(permission)
      ? selected.filter((p) => p !== permission)
      : [...selected, permission]);
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(form); }} className="space-y-6">
      <section className="rounded-2xl border border-[#D6E1EE] bg-white p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-[#102F59]">Personal information</h2>
          <p className="mt-1 text-sm text-[#4778AD]">Contact details used for the faculty account.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" error={errors.full_name}>
            <Input value={form.personal.full_name} onChange={(e) => set("personal", "full_name", e.target.value)} className={controlClass} required />
          </Field>
          <Field label="Email address" error={errors.email}>
            <Input type="email" value={form.personal.email} onChange={(e) => set("personal", "email", e.target.value)} className={controlClass} required />
          </Field>
          <Field label="Country code" error={errors.country_code}>
            <select value={form.personal.country_code} onChange={(e) => set("personal", "country_code", e.target.value)} className={selectClass}>
              {(meta?.country_codes || []).map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Mobile number" error={errors.mobile}>
            <Input inputMode="numeric" value={form.personal.mobile} onChange={(e) => set("personal", "mobile", e.target.value)} className={controlClass} required />
          </Field>
        </div>
      </section>

      <section className="rounded-2xl border border-[#D6E1EE] bg-white p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-[#102F59]">Professional information</h2>
          <p className="mt-1 text-sm text-[#4778AD]">Faculty identity, appointment and academic expertise.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Faculty ID" error={errors.faculty_id}>
            <Input value={form.professional.faculty_id} onChange={(e) => set("professional", "faculty_id", e.target.value.toUpperCase())} className={controlClass} required />
          </Field>
          <Field label="Designation" error={errors.designation}>
            <Input list="faculty-designations" value={form.professional.designation} onChange={(e) => set("professional", "designation", e.target.value)} className={controlClass} required />
            <datalist id="faculty-designations">{(meta?.designations || []).map((v) => <option key={v} value={v} />)}</datalist>
          </Field>
          <Field label="Department" error={errors.department}>
            <Input list="faculty-departments" value={form.professional.department} onChange={(e) => set("professional", "department", e.target.value)} className={controlClass} required />
            <datalist id="faculty-departments">{(meta?.departments || []).map((v) => <option key={v} value={v} />)}</datalist>
          </Field>
          <Field label="Qualification" error={errors.qualification}>
            <Input value={form.professional.qualification} onChange={(e) => set("professional", "qualification", e.target.value)} className={controlClass} required />
          </Field>
          <Field label="Specialization" error={errors.specialization}>
            <Input value={form.professional.specialization} onChange={(e) => set("professional", "specialization", e.target.value)} className={controlClass} required />
          </Field>
          <Field label="Professional experience" error={errors.professional_experience}>
            <Input value={form.professional.professional_experience} onChange={(e) => set("professional", "professional_experience", e.target.value)} placeholder="e.g. 8 years" className={controlClass} required />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Profile description" error={errors.description} optional>
              <Textarea value={form.professional.description || ""} onChange={(e) => set("professional", "description", e.target.value)} className="min-h-24 border-[#D6E1EE] bg-white focus-visible:ring-[#4778AD]" />
            </Field>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#D6E1EE] bg-white p-5 sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#DCE7F4] text-[#102F59]"><ShieldCheck className="h-5 w-5" /></span>
          <div>
            <h2 className="text-lg font-semibold text-[#102F59]">Account information</h2>
            <p className="mt-1 text-sm text-[#4778AD]">No password or authentication secret is collected here.</p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Account status" error={errors.status}>
            <select value={form.account.status} onChange={(e) => set("account", "status", e.target.value)} className={`${selectClass} disabled:bg-[#F4F8FC]`} disabled={lockStatus}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
            {lockStatus && <p className="text-xs text-[#4778AD]">Use the confirmed account actions on the faculty profile to change status.</p>}
          </Field>
          <Field label="Faculty role">
            <Input value="Faculty" readOnly className={`${controlClass} bg-[#F4F8FC]`} />
          </Field>
          <div className="sm:col-span-2">
            <Label className="text-[#172B45]">Permissions</Label>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(meta?.permissions || Object.keys(PERMISSION_LABELS)).map((permission) => (
                <label key={permission} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#D6E1EE] px-3 py-2.5 text-sm text-[#172B45] hover:bg-[#F4F8FC]">
                  <input type="checkbox" checked={(form.account.permissions || []).includes(permission)} onChange={() => togglePermission(permission)} className="h-4 w-4 accent-[#102F59]" />
                  {PERMISSION_LABELS[permission] || permission}
                </label>
              ))}
            </div>
            {errors.permissions && <p className="mt-1 text-xs text-[#b23a52]">{errors.permissions}</p>}
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={busy} className="h-11 rounded-xl bg-[#102F59] px-6 hover:bg-[#0d2544]">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function facultyToForm(faculty) {
  const profile = faculty.faculty_profile || {};
  return {
    personal: {
      full_name: faculty.full_name || "", email: faculty.email || "",
      mobile: faculty.mobile || "", country_code: faculty.country_code || "+91",
    },
    professional: {
      faculty_id: profile.faculty_id || faculty.reference_number || "",
      designation: profile.designation || "", department: profile.department || "",
      qualification: profile.qualification || "", specialization: profile.specialization || "",
      professional_experience: profile.professional_experience || "",
      description: profile.description || "",
    },
    account: {
      status: faculty.account_status || "inactive", role: "faculty",
      permissions: profile.permissions || [],
    },
  };
}

import React from "react";
import { Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PasswordInput } from "@/components/common/PasswordInput";
import { PasswordStrength } from "@/components/common/PasswordStrength";

const selectCls = "mt-1.5 h-11 w-full rounded-xl border border-[#D6E1EE] bg-white px-3 text-sm text-[#172B45] focus:outline-none focus:ring-2 focus:ring-[#4778AD]";
const inputCls = "mt-1.5 h-11 rounded-xl border-[#D6E1EE] focus-visible:ring-[#4778AD]";

function Field({ id, label, error, children }) {
  return (
    <div>
      <Label htmlFor={id} className="text-[#172B45]">{label}</Label>
      {children}
      {error && <p className="mt-1 text-xs text-[#b23a52]" data-testid={`register-${id}-error`}>{error}</p>}
    </div>
  );
}

export function StepPersonal({ form, set, errors, meta }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-5 sm:grid-cols-2" data-testid="register-step-personal">
      <div className="sm:col-span-2">
        <Field id="full_name" label="Full name (as per university records)" error={errors.full_name}>
          <Input id="full_name" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} data-testid="register-full-name-input" className={inputCls} />
        </Field>
      </div>
      <Field id="date_of_birth" label="Date of birth" error={errors.date_of_birth}>
        <Input id="date_of_birth" type="date" max={today} value={form.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} data-testid="register-dob-input" className={inputCls} />
      </Field>
      <Field id="gender" label="Gender" error={errors.gender}>
        <select id="gender" value={form.gender} onChange={(e) => set("gender", e.target.value)} data-testid="register-gender-select" className={selectCls}>
          <option value="">Select</option>
          {meta.genders.map((g) => <option key={g}>{g}</option>)}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field id="email" label="Email address" error={errors.email}>
          <Input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} data-testid="register-email-input" className={inputCls} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field id="mobile" label="Mobile number" error={errors.mobile || errors.country_code}>
          <div className="flex gap-2">
            <select aria-label="Country code" value={form.country_code} onChange={(e) => set("country_code", e.target.value)} data-testid="register-country-code-select" className={`${selectCls} w-40`}>
              {meta.country_codes.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
            <Input id="mobile" inputMode="numeric" value={form.mobile} onChange={(e) => set("mobile", e.target.value.replace(/[^\d\s]/g, ""))} data-testid="register-mobile-input" className={`${inputCls} flex-1`} />
          </div>
        </Field>
      </div>
    </div>
  );
}

function SubjectRow({ s, tag }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] px-4 py-2.5" data-testid={`subject-${s.code}`}>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-[#102F59]">{s.name}</div>
        <div className="font-mono text-xs text-[#4778AD]">{s.code} · {tag}</div>
      </div>
      <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#102F59]">{s.credits} cr</span>
    </div>
  );
}

export function enrollmentSummary(form, subjects) {
  if (!subjects?.configured) return null;
  const elective = subjects.electives.find((e) => e.code === form.elective_code);
  const list = [...subjects.compulsory, ...(elective ? [elective] : [])];
  return { list, count: list.length, credits: list.reduce((a, s) => a + s.credits, 0), elective };
}

export function StepAcademic({ form, set, errors, meta, subjects }) {
  const summary = enrollmentSummary(form, subjects);
  return (
    <div className="space-y-6" data-testid="register-step-academic">
      <div className="rounded-xl border border-[#D6E1EE] bg-[#F4F8FC] px-4 py-3">
        <div className="text-[10px] uppercase tracking-[0.16em] text-[#4778AD]">Programme</div>
        <div className="text-sm font-semibold text-[#102F59]" data-testid="register-programme">{meta.programme.name}</div>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field id="admission_year" label="Admission year" error={errors.admission_year}>
          <select id="admission_year" value={form.admission_year} onChange={(e) => set("admission_year", e.target.value)} data-testid="register-admission-year-select" className={selectCls}>
            <option value="">Select</option>
            {meta.admission_years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </Field>
        <Field id="batch" label="Batch">
          <Input id="batch" value={form.batch} readOnly placeholder="Auto from admission year" data-testid="register-batch-input" className={`${inputCls} bg-[#F4F8FC]`} />
        </Field>
        <Field id="semester" label="Current semester" error={errors.semester}>
          <select id="semester" value={form.semester} onChange={(e) => set("semester", e.target.value)} data-testid="register-semester-select" className={selectCls}>
            <option value="">Select</option>
            {meta.semesters.map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
        </Field>
      </div>

      {(errors.academic || (subjects && !subjects.configured)) && (
        <p className="rounded-xl bg-[#fbe6ea] px-3 py-2.5 text-sm text-[#b23a52]" data-testid="register-academic-error">
          {errors.academic || subjects.message}
        </p>
      )}

      {subjects?.configured && (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-[#102F59]">Compulsory subjects</h3>
            <div className="space-y-2">{subjects.compulsory.map((s) => <SubjectRow key={s.code} s={s} tag="Compulsory" />)}</div>
          </div>
          {subjects.electives.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-[#102F59]">
                {subjects.required_elective_selections === 0 ? "Optional elective" : subjects.required_elective_selections === 1 ? "Choose exactly one elective" : `Choose ${subjects.required_elective_selections} electives`}
              </legend>
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
                {subjects.electives.map((e) => {
                  const on = form.elective_code === e.code;
                  return (
                    <button type="button" key={e.code} role="radio" aria-checked={on} onClick={() => set("elective_code", e.code)}
                      data-testid={`register-elective-${e.code}`}
                      className={`rounded-xl border px-4 py-3 text-left transition-colors ${on ? "border-[#102F59] bg-[#102F59] text-white" : "border-[#D6E1EE] bg-white text-[#102F59] hover:border-[#4778AD]"}`}>
                      <div className="text-sm font-semibold">{e.name}</div>
                      <div className={`font-mono text-xs ${on ? "text-white/70" : "text-[#4778AD]"}`}>{e.code} · {e.credits} cr</div>
                    </button>
                  );
                })}
              </div>
              {errors.elective_code && <p className="mt-1 text-xs text-[#b23a52]" data-testid="register-elective-error">{errors.elective_code}</p>}
            </fieldset>
          )}
          <div className="flex flex-wrap gap-6 rounded-xl bg-[#102F59] px-5 py-4 text-white" data-testid="register-enrollment-summary">
            <div><div className="text-[10px] uppercase tracking-[0.16em] text-white/60">Enrolled subjects</div><div className="text-2xl font-semibold" data-testid="register-subject-count">{summary.count}</div></div>
            <div><div className="text-[10px] uppercase tracking-[0.16em] text-white/60">Total credits</div><div className="text-2xl font-semibold text-[#e8c77d]" data-testid="register-total-credits">{summary.credits}</div></div>
          </div>
        </>
      )}
    </div>
  );
}

function Consent({ k, form, set, error, children }) {
  return (
    <label className="flex items-start gap-3 text-sm text-[#172B45]">
      <Checkbox checked={form[k]} onCheckedChange={(v) => set(k, !!v)} data-testid={`register-${k.replace(/_/g, "-")}-checkbox`} className="mt-0.5" />
      <span>{children}{error && <span className="ml-2 text-xs text-[#b23a52]">{error}</span>}</span>
    </label>
  );
}

export function StepAccount({ form, set, errors }) {
  return (
    <div className="space-y-5" data-testid="register-step-account">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="password" label="Create password" error={errors.password}>
          <PasswordInput id="password" value={form.password} onChange={(e) => set("password", e.target.value)} testId="register-password-input" className="mt-1.5" autoComplete="new-password" />
          <PasswordStrength password={form.password} />
        </Field>
        <Field id="confirm_password" label="Confirm password" error={errors.confirm_password}>
          <PasswordInput id="confirm_password" value={form.confirm_password} onChange={(e) => set("confirm_password", e.target.value)} testId="register-confirm-password-input" className="mt-1.5" autoComplete="new-password" />
        </Field>
      </div>
      <div className="space-y-3 rounded-xl border border-[#D6E1EE] p-4">
        <Consent k="accept_terms" form={form} set={set} error={errors.accept_terms}>I accept the Terms and Conditions of CDOE Student Hub.</Consent>
        <Consent k="accept_privacy" form={form} set={set} error={errors.accept_privacy}>I acknowledge the Privacy Policy and consent to processing of my data for academic purposes.</Consent>
        <Consent k="accept_declaration" form={form} set={set} error={errors.accept_declaration}>I declare that the information provided is true and that I am enrolled with University of Mumbai CDOE.</Consent>
      </div>
    </div>
  );
}

function Section({ title, step, goTo, rows }) {
  return (
    <div className="rounded-xl border border-[#D6E1EE]">
      <div className="flex items-center justify-between border-b border-[#D6E1EE] px-4 py-2.5">
        <h3 className="text-sm font-semibold text-[#102F59]">{title}</h3>
        <button type="button" onClick={() => goTo(step)} data-testid={`register-review-edit-${step + 1}`} className="flex items-center gap-1 text-xs font-medium text-[#4778AD] hover:text-[#102F59]">
          <Pencil className="h-3 w-3" /> Edit
        </button>
      </div>
      <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-[#4778AD]">{k}</dt><dd className="font-medium text-[#172B45]">{v || "—"}</dd></div>
        ))}
      </dl>
    </div>
  );
}

export function StepReview({ form, meta, subjects, goTo }) {
  const summary = enrollmentSummary(form, subjects);
  return (
    <div className="space-y-4" data-testid="register-step-review">
      <Section title="Personal details" step={0} goTo={goTo} rows={[["Full name", form.full_name], ["Date of birth", form.date_of_birth], ["Gender", form.gender], ["Email", form.email], ["Mobile", `${form.country_code} ${form.mobile}`]]} />
      <Section title="Academic details" step={1} goTo={goTo} rows={[["Programme", meta.programme.short_name], ["Admission year / Batch", form.admission_year], ["Semester", form.semester && `Semester ${form.semester}`], ["Elective", summary?.elective?.name], ["Enrolled subjects", summary?.count], ["Total credits", summary?.credits]]} />
      <Section title="Account security" step={2} goTo={goTo} rows={[["Password", "••••••••"], ["Consents", "All accepted"]]} />
      <p className="text-xs text-[#4778AD]">After submission, your registration will be reviewed by the CDOE administration. You can sign in to check its status.</p>
    </div>
  );
}

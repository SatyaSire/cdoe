import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, ArrowLeft, ArrowRight, Check, BookOpen, AlertCircle } from "lucide-react";
import { api, errText } from "@/lib/api";
import { AuthShell } from "@/components/common/AuthShell";
import { Spinner } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { StepPersonal, StepAcademic, StepAccount, StepReview } from "@/pages/auth/RegisterSteps";

const DRAFT_KEY = "cdoe_reg_draft";
const STEPS = ["Personal Details", "Academic Details", "Account Security", "Review & Submit"];
const STEP_FIELDS = [
  ["full_name", "date_of_birth", "gender", "email", "mobile", "country_code"],
  ["admission_year", "batch", "semester", "elective_code", "academic"],
  ["password", "confirm_password", "accept_terms", "accept_privacy", "accept_declaration"],
];
const EMPTY = {
  full_name: "", date_of_birth: "", gender: "", email: "", country_code: "+91", mobile: "",
  admission_year: "", batch: "", semester: "", elective_code: "",
  password: "", confirm_password: "", accept_terms: false, accept_privacy: false, accept_declaration: false,
};

function loadDraft() {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "{}"), password: "", confirm_password: "" };
  } catch {
    return EMPTY;
  }
}

function RegistrationForm() {
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(loadDraft);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState("");
  const [subjects, setSubjects] = useState(null);
  const [subjectsLoading, setSubjectsLoading] = useState(false);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    setMetaError("");
    try {
      const { data } = await api.get("/academic/meta");
      if (!data?.programme?.code || !data.programme.name || !Array.isArray(data.genders) ||
          !Array.isArray(data.country_codes) || !Array.isArray(data.admission_years) ||
          !Array.isArray(data.semesters)) {
        throw new Error("The registration configuration is incomplete. Please try again later.");
      }
      setMeta(data);
    } catch (error) {
      setMeta(null);
      setMetaError(errText(error, "Unable to load academic configuration."));
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const { password, confirm_password, ...rest } = form;
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(rest));
    } catch {
      setTopError("Browser storage is unavailable. Your registration draft will not be saved if you leave this page.");
    }
  }, [form]);

  useEffect(() => {
    let active = true;
    if (!form.admission_year || !form.semester) {
      setSubjects(null);
      setSubjectsLoading(false);
      return () => { active = false; };
    }
    setSubjects(null);
    setSubjectsLoading(true);
    api.get("/academic/config", { params: { admission_year: form.admission_year, semester: form.semester } })
      .then(({ data }) => {
        if (!active) return;
        if (!Array.isArray(data?.compulsory) || !Array.isArray(data?.electives)) {
          setSubjects({ configured: false, compulsory: [], electives: [], message: "Academic subject configuration is incomplete. Please try again." });
          return;
        }
        setSubjects(data);
      })
      .catch((error) => {
        if (active) setSubjects({
          configured: false, compulsory: [], electives: [],
          message: errText(error, "Unable to load subjects for this academic offering."),
        });
      })
      .finally(() => { if (active) setSubjectsLoading(false); });
    return () => { active = false; };
  }, [form.admission_year, form.semester]);

  const set = (k, v) => {
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (k === "admission_year") next.batch = v;
      if (k === "admission_year" || k === "semester") next.elective_code = "";
      return next;
    });
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const ctx = useMemo(() => ({ form, set, errors, meta, subjects }), [form, errors, meta, subjects]);

  const validateStep = async (i) => {
    const e = {};
    if (i === 0) {
      const name = form.full_name.trim();
      if (!name) e.full_name = "Full name is required.";
      else if (!/^[A-Za-z][A-Za-z .'-]{1,78}[A-Za-z.]$/.test(name)) e.full_name = "Use letters, spaces, dots, apostrophes or hyphens only.";
      if (!form.date_of_birth) e.date_of_birth = "Date of birth is required.";
      else if (new Date(form.date_of_birth) > new Date()) e.date_of_birth = "Date of birth cannot be in the future.";
      if (!form.gender) e.gender = "Select your gender.";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
      const cc = meta?.country_codes.find((c) => c.code === form.country_code);
      const digits = form.mobile.replace(/\D/g, "");
      if (!digits) e.mobile = "Mobile number is required.";
      else if (cc && digits.length !== cc.digits) e.mobile = `Mobile number must be ${cc.digits} digits.`;
      if (!e.email || !e.mobile) {
        try {
          const { data } = await api.get("/auth/check-availability", { params: { email: e.email ? undefined : form.email.trim(), mobile: e.mobile ? undefined : digits } });
          if (data.email_available === false) e.email = "An account with this email already exists.";
          if (data.mobile_available === false) e.mobile = "An account with this mobile number already exists.";
        } catch {
          /* server re-validates on submit */
        }
      }
    }
    if (i === 1) {
      if (!form.admission_year) e.admission_year = "Select your admission year.";
      if (!form.semester) e.semester = "Select your semester.";
      if (subjectsLoading) e.academic = "Academic subject configuration is still loading.";
      else if (!subjects) e.academic = "Select an admission year and semester to load subjects.";
      else if (!subjects.configured) e.academic = subjects.message || "No academic configuration available.";
      else if ((subjects?.required_elective_selections ?? (subjects?.electives?.length ? 1 : 0)) > 1) e.academic = "This offering requires multiple elective selections. Please contact CDOE administration.";
      else if ((subjects?.required_elective_selections ?? (subjects?.electives?.length ? 1 : 0)) === 1 && !form.elective_code) e.elective_code = "Select exactly one elective.";
    }
    if (i === 2) {
      const { password: pw } = form;
      const types = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
      if (pw.length < 8 || types < 3) e.password = "At least 8 characters with 3 of: uppercase, lowercase, number, symbol.";
      if (pw !== form.confirm_password) e.confirm_password = "Passwords do not match.";
      if (!form.accept_terms) e.accept_terms = "Required.";
      if (!form.accept_privacy) e.accept_privacy = "Required.";
      if (!form.accept_declaration) e.accept_declaration = "Required.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await validateStep(step);
      if (ok) {
        setStep((s) => s + 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (error) {
      setTopError(errText(error, "Unable to validate this step. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setTopError("");
    try {
      const { data } = await api.post("/auth/register", {
        personal: { full_name: form.full_name.trim(), date_of_birth: form.date_of_birth, gender: form.gender, email: form.email.trim(), mobile: form.mobile, country_code: form.country_code },
        academic: { programme: meta.programme.code, admission_year: form.admission_year, batch: form.batch, semester: Number(form.semester), elective_code: form.elective_code },
        account: { password: form.password, confirm_password: form.confirm_password, accept_terms: form.accept_terms, accept_privacy: form.accept_privacy, accept_declaration: form.accept_declaration },
      });
      let storageWarning = "";
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        storageWarning = " Your browser could not clear the saved registration draft; clear this site's session data when convenient.";
      }
      navigate("/registration-submitted", {
        replace: true,
        state: { reference: data.reference_number, email: data.email, storageWarning },
      });
    } catch (err) {
      const serverErrors = err?.response?.data?.detail?.errors;
      if (serverErrors) {
        setErrors(serverErrors);
        const idx = STEP_FIELDS.findIndex((fs) => fs.some((f) => serverErrors[f]));
        if (idx >= 0) setStep(idx);
        setTopError("Please correct the highlighted fields.");
      } else {
        setTopError(errText(err, "Registration failed. Please try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  if (metaLoading) return <Spinner full label="Loading registration" />;

  if (!meta) {
    return (
      <AuthShell wide>
        <div className="rounded-3xl border border-[#D6E1EE] bg-white p-6 shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-8">
          <div role="alert" data-testid="register-configuration-error" className="flex items-start gap-3 rounded-xl border border-[#f1c4cd] bg-[#fbe6ea] p-4 text-sm text-[#b23a52]">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h1 className="font-semibold">Registration is temporarily unavailable</h1>
              <p className="mt-1">{metaError || "Academic configuration could not be loaded."}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Link to="/login" data-testid="register-login-link" className="text-sm font-medium text-[#4778AD] hover:text-[#102F59]">
              Already registered? Sign in
            </Link>
            <Button onClick={loadMeta} disabled={metaLoading} data-testid="register-retry-button" className="rounded-xl bg-[#102F59] hover:bg-[#0d2544]">
              Try again
            </Button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide>
      <div className="rounded-3xl border border-[#D6E1EE] bg-white shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)]" data-testid="register-wizard">
        <div className="border-b border-[#D6E1EE] p-6 sm:p-8">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">
            <BookOpen className="h-4 w-4" /> Student Registration
          </p>
          <h1 className="mt-2 font-serif-display text-2xl font-semibold text-[#102F59] sm:text-3xl">Create your CDOE account</h1>
          <ol className="mt-6 grid grid-cols-4 gap-2" data-testid="register-stepper">
            {STEPS.map((s, i) => (
              <li key={s} data-testid={`register-step-indicator-${i + 1}`} aria-current={i === step ? "step" : undefined}>
                <div className={`h-1.5 rounded-full transition-colors ${i <= step ? "bg-[#102F59]" : "bg-[#DCE7F4]"}`} />
                <div className={`mt-2 flex items-center gap-1.5 text-[11px] sm:text-xs ${i === step ? "font-semibold text-[#102F59]" : "text-[#4778AD]"}`}>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] ${i < step ? "bg-[#2f7d5b] text-white" : i === step ? "bg-[#C99A35] text-white" : "bg-[#DCE7F4] text-[#4778AD]"}`}>
                    {i < step ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className="hidden sm:inline">{s}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm font-medium text-[#102F59] sm:hidden">Step {step + 1}: {STEPS[step]}</p>
        </div>

        <div className="p-6 sm:p-8">
          {topError && (
            <div role="alert" data-testid="register-error" className="mb-5 flex items-start gap-2 rounded-xl border border-[#f1c4cd] bg-[#fbe6ea] px-3 py-2.5 text-sm text-[#b23a52]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {topError}
            </div>
          )}
          {meta && step === 0 && <StepPersonal {...ctx} />}
          {meta && step === 1 && <StepAcademic {...ctx} />}
          {meta && step === 2 && <StepAccount {...ctx} />}
          {meta && step === 3 && <StepReview {...ctx} goTo={setStep} />}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-[#D6E1EE] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          {step === 0 ? (
            <Link to="/login" data-testid="register-login-link" className="text-center text-sm font-medium text-[#4778AD] hover:text-[#102F59]">
              Already registered? Sign in
            </Link>
          ) : (
            <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={busy} data-testid="register-back-button" className="rounded-xl border-[#D6E1EE] text-[#102F59]">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          )}
          {step < 3 ? (
            <Button onClick={next} disabled={busy} data-testid="register-next-button" className="rounded-xl bg-[#102F59] hover:bg-[#0d2544]">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Continue <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={submit} disabled={busy} data-testid="register-submit-button" className="rounded-xl bg-[#C99A35] text-white hover:bg-[#b5882b]">
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting…</> : "Submit Registration"}
            </Button>
          )}
        </div>
      </div>
    </AuthShell>
  );
}

class RegistrationErrorBoundary extends React.Component {
  state = { error: null, resetKey: 0 };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Registration page failed to render.", error, info);
  }

  retry = () => this.setState((state) => ({
    error: null,
    resetKey: state.resetKey + 1,
  }));

  render() {
    if (this.state.error) {
      return (
        <AuthShell wide>
          <div role="alert" className="rounded-3xl border border-[#f1c4cd] bg-white p-6 text-[#b23a52] shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-8">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h1 className="font-semibold">Registration could not be displayed</h1>
                <p className="mt-1 text-sm">An unexpected page error occurred. Please try again or return to sign in.</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-between gap-3">
              <Link to="/login" className="self-center text-sm font-medium text-[#4778AD] hover:text-[#102F59]">Return to sign in</Link>
              <Button onClick={this.retry} className="rounded-xl bg-[#102F59] hover:bg-[#0d2544]">Try again</Button>
            </div>
          </div>
        </AuthShell>
      );
    }
    return <RegistrationForm key={this.state.resetKey} />;
  }
}

export default function Register() {
  return <RegistrationErrorBoundary />;
}

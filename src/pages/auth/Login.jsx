import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, AlertCircle, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { api, errText } from "@/lib/api";
import { AuthShell } from "@/components/common/AuthShell";
import { PasswordInput } from "@/components/common/PasswordInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DemoAccountsPanel } from "@/pages/auth/DemoAccountsPanel";
import { homePathForRole, safeRedirect } from "@/config/roleMeta";

export function destinationAfterLogin(data, redirect) {
  const role = data.user?.active_role;
  if (role === "student" && data.user?.status !== "approved") return "/student/status";
  const home = homePathForRole(role);
  const base = home.split("/")[1];
  const safe = safeRedirect(redirect, null);
  return safe && safe.startsWith(`/${base}/`) ? safe : home;
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get("redirect");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [fieldErr, setFieldErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    api.get("/academic/meta").then(({ data }) => setDemoMode(!!data.demo_mode)).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const fe = {};
    if (!email.trim()) fe.email = "Email is required.";
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) fe.email = "Enter a valid email address.";
    if (!password) fe.password = "Password is required.";
    setFieldErr(fe);
    setError("");
    if (Object.keys(fe).length) return;
    setBusy(true);
    try {
      const data = await login(email.trim(), password);
      toast.success(`Welcome, ${data.user.full_name}`);
      navigate(destinationAfterLogin(data, redirect), { replace: true });
    } catch (err) {
      const code = err?.response?.data?.detail?.code;
      if (code === "ACCOUNT_SUSPENDED") return navigate("/account/suspended", { replace: true });
      setError(errText(err, "Unable to sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell wide={demoMode}>
      <div className={`grid w-full grid-cols-1 gap-6 ${demoMode ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}>
        <form
          onSubmit={submit}
          noValidate
          data-testid="login-form"
          className="min-w-0 rounded-3xl border border-[#D6E1EE] bg-white p-6 shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-9"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">Student & Staff Sign In</p>
          <h1 className="mt-2 font-serif-display text-3xl font-semibold text-[#102F59]">Welcome back</h1>
          <p className="mt-1.5 text-sm text-[#4778AD]">Sign in to your CDOE academic workspace.</p>

          {error && (
            <div role="alert" data-testid="login-error" className="mt-5 flex items-start gap-2 rounded-xl border border-[#f1c4cd] bg-[#fbe6ea] px-3 py-2.5 text-sm text-[#b23a52]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="email" className="text-[#172B45]">Email address</Label>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
                data-testid="login-email-input" aria-invalid={!!fieldErr.email} placeholder="you@example.com"
                className="mt-1.5 h-11 rounded-xl border-[#D6E1EE] focus-visible:ring-[#4778AD]" />
              {fieldErr.email && <p className="mt-1 text-xs text-[#b23a52]" data-testid="login-email-error">{fieldErr.email}</p>}
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-[#172B45]">Password</Label>
                <Link to="/forgot-password" data-testid="login-forgot-link" className="text-xs font-medium text-[#4778AD] hover:text-[#102F59] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <PasswordInput id="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} testId="login-password-input" className="mt-1.5" />
              {fieldErr.password && <p className="mt-1 text-xs text-[#b23a52]" data-testid="login-password-error">{fieldErr.password}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm text-[#172B45]">
              <Checkbox checked={remember} onCheckedChange={(v) => setRemember(!!v)} data-testid="login-remember-checkbox" />
              Keep me signed in on this device
            </label>
          </div>

          <Button type="submit" disabled={busy} data-testid="login-submit-button"
            className="mt-6 h-11 w-full rounded-xl bg-[#102F59] text-white transition-colors hover:bg-[#0d2544]">
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…</> : <>Sign In <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>

          <p className="mt-6 text-center text-sm text-[#4778AD]">
            New M.Sc. CS student?{" "}
            <Link to="/register" data-testid="login-register-link" className="font-semibold text-[#102F59] hover:underline">
              Create your account
            </Link>
          </p>
        </form>

        {demoMode && <DemoAccountsPanel redirect={redirect} />}
      </div>
    </AuthShell>
  );
}

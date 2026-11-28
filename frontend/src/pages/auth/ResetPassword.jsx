import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, LinkIcon, CheckCircle2 } from "lucide-react";
import { api, errText } from "@/lib/api";
import { AuthShell } from "@/components/common/AuthShell";
import { StatusScreen } from "@/components/common/StatusScreen";
import { Spinner } from "@/components/common/States";
import { PasswordInput } from "@/components/common/PasswordInput";
import { PasswordStrength, isPasswordValid } from "@/components/common/PasswordStrength";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const REASONS = {
  invalid: "This reset link is invalid.",
  used: "This reset link has already been used.",
  expired: "This reset link has expired.",
};

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const navigate = useNavigate();
  const [state, setState] = useState("checking");
  const [reason, setReason] = useState("invalid");
  const [pw, setPw] = useState("");
  const [cpw, setCpw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setState("bad");
      return;
    }
    api.get("/auth/reset-password/validate", { params: { token } })
      .then(({ data }) => {
        if (data.valid) setState("form");
        else { setReason(data.reason); setState("bad"); }
      })
      .catch(() => setState("bad"));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!isPasswordValid(pw)) return setErr("Password does not meet the strength requirements.");
    if (pw !== cpw) return setErr("Passwords do not match.");
    setErr("");
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, password: pw, confirm_password: cpw });
      setState("done");
    } catch (e2) {
      setErr(errText(e2));
    } finally {
      setBusy(false);
    }
  };

  if (state === "checking") return <Spinner full label="Validating reset link" />;
  if (state === "bad")
    return <StatusScreen testId="reset-invalid-screen" icon={LinkIcon} iconTone="danger" badge="Link unavailable" badgeTone="danger"
      title={REASONS[reason] || REASONS.invalid} message="Request a new password reset link to continue."
      primary={{ label: "Request new link", to: "/forgot-password" }} secondary={{ label: "Back to sign in", to: "/login" }} />;
  if (state === "done")
    return <StatusScreen testId="reset-success-screen" icon={CheckCircle2} iconTone="success" badge="Password updated" badgeTone="success"
      title="Your password has been reset" message="For your security, all previous sessions were signed out. Sign in with your new password."
      primary={{ label: "Sign in", onClick: () => navigate("/login", { replace: true }) }} />;

  return (
    <AuthShell>
      <form onSubmit={submit} noValidate data-testid="reset-password-form" className="rounded-3xl border border-[#D6E1EE] bg-white p-7 shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">Password Recovery</p>
        <h1 className="mt-2 font-serif-display text-3xl font-semibold text-[#102F59]">Set a new password</h1>
        <div className="mt-6 space-y-4">
          <div>
            <Label htmlFor="rp-pw">New password</Label>
            <PasswordInput id="rp-pw" value={pw} onChange={(e) => setPw(e.target.value)} testId="reset-password-input" className="mt-1.5" autoComplete="new-password" />
            <PasswordStrength password={pw} />
          </div>
          <div>
            <Label htmlFor="rp-cpw">Confirm new password</Label>
            <PasswordInput id="rp-cpw" value={cpw} onChange={(e) => setCpw(e.target.value)} testId="reset-confirm-input" className="mt-1.5" autoComplete="new-password" />
          </div>
          {err && <p className="text-xs text-[#b23a52]" data-testid="reset-error">{err}</p>}
        </div>
        <Button type="submit" disabled={busy} data-testid="reset-submit-button" className="mt-6 h-11 w-full rounded-xl bg-[#102F59] hover:bg-[#0d2544]">
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Updating…</> : "Update password"}
        </Button>
      </form>
    </AuthShell>
  );
}

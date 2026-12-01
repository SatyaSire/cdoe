import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, MailCheck, ArrowLeft } from "lucide-react";
import { api, errText } from "@/lib/api";
import { AuthShell } from "@/components/common/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErr("Enter a valid email address.");
    setErr("");
    setBusy(true);
    try {
      await api.post("/auth/forgot-password", { email: email.trim() });
      setSent(true);
    } catch (e2) {
      setErr(errText(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="rounded-3xl border border-[#D6E1EE] bg-white p-7 shadow-[0_20px_50px_-10px_rgba(16,47,89,0.18)] sm:p-9" data-testid="forgot-password-card">
        {sent ? (
          <div className="text-center" data-testid="forgot-password-sent">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-[#e3f2ea] text-[#2f7d5b]">
              <MailCheck className="h-8 w-8" />
            </div>
            <h1 className="font-serif-display text-2xl font-semibold text-[#102F59]">Check your inbox</h1>
            <p className="mt-3 text-sm text-[#172B45]/80">
              If an account exists for <strong>{email}</strong>, a secure reset link has been sent. The link expires in 60 minutes and can be used once.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C99A35]">Password Recovery</p>
            <h1 className="mt-2 font-serif-display text-3xl font-semibold text-[#102F59]">Forgot your password?</h1>
            <p className="mt-1.5 text-sm text-[#4778AD]">Enter your registered email and we'll send a reset link.</p>
            <div className="mt-6">
              <Label htmlFor="fp-email">Email address</Label>
              <Input id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                data-testid="forgot-email-input" className="mt-1.5 h-11 rounded-xl border-[#D6E1EE]" />
              {err && <p className="mt-1 text-xs text-[#b23a52]" data-testid="forgot-email-error">{err}</p>}
            </div>
            <Button type="submit" disabled={busy} data-testid="forgot-submit-button" className="mt-6 h-11 w-full rounded-xl bg-[#102F59] hover:bg-[#0d2544]">
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending…</> : "Send reset link"}
            </Button>
          </form>
        )}
        <Link to="/login" data-testid="forgot-back-to-login" className="mt-6 flex items-center justify-center gap-1.5 text-sm font-medium text-[#4778AD] hover:text-[#102F59]">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </div>
    </AuthShell>
  );
}

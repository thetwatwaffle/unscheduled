import { createFileRoute, Link } from "@tanstack/react-router";
import { useContext, useEffect, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { RecoverySessionContext } from "@/components/account-session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { notifyPasswordChanged } from "@/lib/account-emails.functions";

export const Route = createFileRoute("/reset-password")({ head: () => ({ meta: [
  { title: "Reset Password — The Reference Standard" }, { name: "description", content: "Choose a new password after opening your TRS recovery link." },
  { property: "og:title", content: "TRS Password Reset" }, { property: "og:description", content: "Secure member password recovery for The Reference Standard." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
] }), component: ResetPasswordPage });

function ResetPasswordPage() {
  const recovery = useContext(RecoverySessionContext);
  const warnPasswordChange = useServerFn(notifyPasswordChanged);
  const [hashRecovery, setHashRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  useEffect(() => { setHashRecovery(new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery"); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password.length < 12 || password.length > 72 || password !== form.get("confirmPassword")) { setError("Use at least 12 characters and make sure the passwords match."); return; }
    if (!recovery && !hashRecovery) { setError("Open a valid password recovery link first."); return; }
    setBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) { setError("This recovery link has expired. Request a new one."); return; }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) { setError("Password could not be reset. Request a new link or choose a stronger password."); return; }
      void warnPasswordChange().catch(() => undefined);
      setSuccess(true);
    } catch { setError("Password could not be reset. Please try again."); }
    finally { setBusy(false); }
  }
  return <AccountFrame><main className="mx-auto max-w-md px-5 py-16 md:py-24">
    <p className="font-mono text-xs uppercase text-primary">Account recovery</p><h1 className="mt-4 font-display text-4xl font-semibold">Reset password.</h1>
    {success ? <div className="mt-8"><p role="status" className="text-primary">Your password has been reset.</p><Button asChild className="mt-5"><Link to="/account">My account</Link></Button></div> : recovery || hashRecovery ?
      <form onSubmit={submit} className="mt-8 space-y-5"><div><label htmlFor="password" className="text-sm">New password</label><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className="mt-2 h-12" /></div>
        <div><label htmlFor="confirmPassword" className="text-sm">Confirm password</label><Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className="mt-2 h-12" /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button type="submit" disabled={busy}><KeyRound /> {busy ? "Saving…" : "Reset password"}</Button>
      </form> : <p className="mt-8 text-muted-foreground">Open the link in your password reset email, or <Link to="/forgot-password" className="text-primary">request a new link.</Link></p>}
  </main></AccountFrame>;
}
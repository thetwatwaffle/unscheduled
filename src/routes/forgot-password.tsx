import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { finishEmailConfirmations } from "@/lib/account-emails.functions";
import { Mail } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { isRealEmail } from "@/lib/account-schema";
import { warmUpLoginLocation } from "@/lib/login-location-warmup";

export const Route = createFileRoute("/forgot-password")({ head: () => ({ meta: [
  { title: "Forgot Password — The Reference Standard" }, { name: "description", content: "Request a password reset for your TRS member account." },
  { property: "og:title", content: "TRS Password Help" }, { property: "og:description", content: "Password recovery for TRS members with a linked email address." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
] }), component: ForgotPasswordPage });

function ForgotPasswordPage() {
  const finishConfirmations = useServerFn(finishEmailConfirmations);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    try {
      if (!isRealEmail(email)) { setError("Enter your linked email address, or contact the admin team."); return; }
      // An address confirmed moments ago on another device must already count, or the reset would go nowhere.
      await finishConfirmations().catch(() => undefined);
      const { error: sendError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
      if (sendError) { setError("Could not send the reset request. Please try again or contact the admin team."); return; }
      setStatus("If this email is linked to an account, a password reset link is on its way.");
    } catch { setError("Could not send the reset request. Please try again."); }
    finally { setBusy(false); }
  }
  return <AccountFrame><main className="mx-auto max-w-md px-5 py-16 md:py-24">
    <p className="font-mono text-xs uppercase text-primary">Account recovery</p><h1 className="mt-4 font-display text-4xl font-semibold">Forgot password?</h1>
    <form onSubmit={submit} className="mt-8 space-y-5"><div><label htmlFor="email" className="text-sm">Linked email address</label><Input id="email" name="email" type="email" required autoComplete="email" className="mt-2 h-12" /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{status && <p role="status" className="text-sm text-primary">{status}</p>}
      <Button type="submit" disabled={busy}><Mail /> {busy ? "Sending…" : "Send reset link"}</Button>
    </form><p className="mt-8 text-sm leading-relaxed text-muted-foreground">No email linked yet? <Link to="/contact" className="text-primary">Contact the admin team.</Link></p><Link to="/auth" onClick={warmUpLoginLocation} className="mt-5 inline-block text-sm">Back to login</Link>
  </main></AccountFrame>;
}
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";

/** Seconds a member waits between resends; the sign-in service enforces its own limit as well. */
export const RESEND_WAIT_SECONDS = 60;

/**
 * Sends the confirmation link for a not-yet-confirmed address again.
 * Asking for the same address a second time issues a fresh link, so the
 * earlier email stops working and only the newest one confirms.
 */
export function ResendEmailConfirmation({ pendingEmail, className = "" }: { pendingEmail: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true); setStatus(""); setError("");
    try {
      const { error: sendError } = await supabase.auth.updateUser({ email: pendingEmail }, { emailRedirectTo: `${window.location.origin}/auth` });
      if (sendError) {
        const limited = sendError.status === 429;
        if (limited) setWait(RESEND_WAIT_SECONDS);
        setError(limited ? "A confirmation email was sent a moment ago. Please wait a minute before asking again." : "The confirmation email could not be sent again. Please try again or contact the admin team.");
        return;
      }
      setWait(RESEND_WAIT_SECONDS);
      setStatus("Sent again. Use the newest email; earlier links no longer work.");
    } catch { setError("The confirmation email could not be sent again. Please try again."); }
    finally { setBusy(false); }
  }

  return <div className={className}>
    <Button type="button" variant="outline" className="w-full" disabled={busy || wait > 0} onClick={() => void resend()}>
      <RefreshCw aria-hidden />{busy ? "Sending…" : wait > 0 ? `Resend available in ${wait}s` : "Resend confirmation email"}
    </Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    {status && <p role="status" className="mt-2 text-sm text-primary">{status}</p>}
  </div>;
}

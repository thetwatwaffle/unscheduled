import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { Eye, EyeOff, LogIn, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountFrame } from "@/components/account-frame";
import { useAccountSession } from "@/components/account-session";
import { loginMember, verifyMemberCredentials } from "@/lib/accounts.functions";
import { finishEmailConfirmations } from "@/lib/account-emails.functions";
import { emailLinkOutcome } from "@/lib/email-link-outcome";
import { LOGIN_FAILED_MESSAGE, SIGN_IN_ERROR_MESSAGE } from "@/lib/location-failsafe";
import { stopLoginLocationWatch } from "@/lib/login-location-warmup";
import { LocationDataAgreement } from "@/components/location-data-agreement";
import { supabase } from "@/integrations/supabase/client";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { rememberPasswordLogin } from "@/lib/device-unlock";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [
    { title: "Member Login — The Reference Standard" },
    { name: "description", content: "Sign in to your staff-created TRS member account." },
    { property: "og:title", content: "TRS Member Login" },
    { property: "og:description", content: "Member access for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>): { next?: string } => (typeof s["next"] === "string" ? { next: s["next"] } : {}),
  component: LoginPage,
});

// The confirmation link returns here with its result after the "#". Read it as the page loads, before anything can tidy the address bar.
let landingHash = typeof window === "undefined" ? "" : window.location.hash;

function LoginPage() {
  const user = useAccountSession();
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const login = useServerFn(loginMember);
  const verify = useServerFn(verifyMemberCredentials);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<"idle" | "verifying" | "locating" | "signing">("idle");
  const [error, setError] = useState("");
  // Held only in memory between the password check and the location check, then cleared.
  const pending = useRef<{ username: string; password: string } | null>(null);
  const busy = phase !== "idle";
  // Once a login here succeeds the page is about to change, so keep the form in place instead of
  // swapping to the signed-in layout for a moment: that swap made the whole page jump.
  const [entered, setEntered] = useState(false);
  const showMember = Boolean(user) && !entered;
  const finishConfirmations = useServerFn(finishEmailConfirmations);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const outcome = emailLinkOutcome(window.location.hash || landingHash);
    landingHash = "";
    if (!outcome) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (outcome === "expired") { setNotice("That confirmation link has expired or was already used. Log in and tap “Resend confirmation email” to get a fresh one."); return; }
    setNotice("Confirming your email address…");
    void finishConfirmations().then((result) => setNotice(result.confirmed
      ? "Your email address is confirmed. “Forgot password” can now reach you."
      : "That link was accepted. If you are replacing an older email address, also open the link sent to that address to finish the change."))
      .catch(() => setNotice("That link was accepted. Log in to finish confirming your email address."));
  }, [finishConfirmations]);
  useEffect(() => {
    const message = sessionStorage.getItem("trs-access-message");
    if (message) { setError(message); sessionStorage.removeItem("trs-access-message"); }
  }, []);
  async function finish(username: string, password: string, location?: { lat: number; lng: number; accuracy: number }) {
    setPhase("signing");
    try {
      const result = await login({ data: location ? { username, password, location } : { username, password } });
      if (!result.success) { setError(result.message); return; }
      setEntered(true);
      const { data: auth, error: sessionError } = await supabase.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
      if (sessionError || !auth.user) { setEntered(false); setError(SIGN_IN_ERROR_MESSAGE); return; }
      rememberPasswordLogin(auth.user.id);
      // An outside-connection approval sends members here first; return them to it after sign-in.
      const back = oauthReturnPath(next);
      if (back !== "/") await navigate({ href: back }); else await navigate({ to: "/vault" });
    } catch { setEntered(false); setError(SIGN_IN_ERROR_MESSAGE); }
    finally { pending.current = null; setPhase("idle"); }
  }
  async function locateAndLogin() {
    const credentials = pending.current;
    if (!credentials) { setPhase("idle"); return; }
    setPhase("locating");
    let position: GeolocationPosition;
    try {
      position = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!("geolocation" in navigator)) { reject(new Error("unsupported")); return; }
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
      });
    } catch { pending.current = null; setError(LOGIN_FAILED_MESSAGE); setPhase("idle"); return; }
    finally { stopLoginLocationWatch(); }
    await finish(credentials.username, credentials.password, { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? ""); const password = String(form.get("password") ?? "");
    setPhase("verifying"); setError("");
    try {
      const result = await verify({ data: { username, password } });
      if (!result.success) { setError(result.message); setPhase("idle"); return; }
      if (!result.locationRequired) { await finish(username, password); return; }
      pending.current = { username, password };
      await locateAndLogin();
    } catch { pending.current = null; setError(SIGN_IN_ERROR_MESSAGE); setPhase("idle"); }
  }
  return <div className="session-swap"><AccountFrame signedIn={showMember}>
    <main className="mx-auto max-w-md px-5 py-16 md:py-24">
      <p className="font-mono text-xs uppercase text-primary">Member access</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">Log in.</h1>
      {notice && <p role="status" data-testid="email-link-notice" className="mt-6 rounded-lg border border-primary/60 bg-card p-4 text-sm leading-6">{notice}</p>}
      {showMember ? <Button asChild className="mt-8"><Link to="/vault">Enter the Vault <ArrowRight /></Link></Button> : <>
        <div data-testid="login-box" className="mt-8 rounded-lg border border-neon-pink px-4 pb-3 pt-5 shadow-[0_0_10px_-4px_var(--neon-pink)] sm:px-5">
        <form onSubmit={submit} autoComplete="off" className="space-y-5">
          <div><label htmlFor="username" className="text-sm">Display name or email</label>
            <Input id="username" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254} className="mt-2 h-12" /></div>
          <div><label htmlFor="password" className="text-sm">Password</label>
            <div className="relative mt-2"><Input id="password" name="password" type={visible ? "text" : "password"} autoComplete="new-password" data-lpignore="true" required className="h-12 pr-12" />
              <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1 h-10 w-10" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff /> : <Eye />}</Button>
            </div></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="h-12 w-full"><LogIn /> {busy ? "Signing in…" : "Log in"}</Button>
        </form>
        <div className="mt-4 flex items-end justify-between gap-3">
          <Link to="/forgot-password" className="text-xs leading-none text-muted-foreground hover:text-foreground">Forgot password?</Link>
          <LocationDataAgreement />
        </div>
        </div>
        <p className="mt-8 border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground">Accounts are created by the admin team. <Link to="/contact" className="text-primary">Contact us</Link> if you need access.</p>
      </>}
    </main>
  </AccountFrame></div>;
}
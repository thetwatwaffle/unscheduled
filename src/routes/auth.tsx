import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { Eye, EyeOff, LogIn, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountFrame } from "@/components/account-frame";
import { useAccountSession } from "@/components/account-session";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loginMember, verifyMemberCredentials } from "@/lib/accounts.functions";
import { LOCATION_DIALOG_BODY } from "@/lib/location-failsafe";
import { LocationDataAgreement } from "@/components/location-data-agreement";
import { supabase } from "@/integrations/supabase/client";
import { oauthReturnPath } from "@/lib/oauth-return-path";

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

function LoginPage() {
  const user = useAccountSession();
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const login = useServerFn(loginMember);
  const verify = useServerFn(verifyMemberCredentials);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<"idle" | "verifying" | "locating" | "signing">("idle");
  const [needLocation, setNeedLocation] = useState(false);
  const [error, setError] = useState("");
  // Held only in memory between the password check and the location check, then cleared.
  const pending = useRef<{ username: string; password: string } | null>(null);
  const busy = phase !== "idle";
  useEffect(() => {
    const message = sessionStorage.getItem("trs-access-message");
    if (message) { setError(message); sessionStorage.removeItem("trs-access-message"); }
  }, []);
  async function finish(username: string, password: string, location?: { lat: number; lng: number; accuracy: number }) {
    setPhase("signing");
    try {
      const result = await login({ data: location ? { username, password, location } : { username, password } });
      if (!result.success) { setError(result.message); return; }
      const { error: sessionError } = await supabase.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
      if (sessionError) { setError("Could not sign in. Please try again."); return; }
      // An outside-connection approval sends members here first; return them to it after sign-in.
      const back = oauthReturnPath(next);
      if (back !== "/") await navigate({ href: back }); else await navigate({ to: "/vault" });
    } catch { setError("Could not sign in. Please try again."); }
    finally { pending.current = null; setPhase("idle"); }
  }
  async function locateAndLogin() {
    const credentials = pending.current;
    if (!credentials) { setNeedLocation(false); setPhase("idle"); return; }
    setNeedLocation(false); setPhase("locating");
    let position: GeolocationPosition;
    try {
      position = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!("geolocation" in navigator)) { reject(new Error("unsupported")); return; }
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
      });
    } catch { setPhase("idle"); setNeedLocation(true); return; }
    await finish(credentials.username, credentials.password, { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy });
  }
  function cancelLocation() { pending.current = null; setNeedLocation(false); setPhase("idle"); }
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
    } catch { pending.current = null; setError("Could not sign in. Please try again."); setPhase("idle"); }
  }
  return <AccountFrame signedIn={Boolean(user)}>
    <main className="mx-auto max-w-md px-5 py-16 md:py-24">
      <p className="font-mono text-xs uppercase text-primary">Member access</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">Log in.</h1>
      {user ? <Button asChild className="mt-8"><Link to="/vault">Enter the Vault <ArrowRight /></Link></Button> : <>
        <form onSubmit={submit} autoComplete="off" className="mt-8 space-y-5">
          <div><label htmlFor="username" className="text-sm">Display name or email</label>
            <Input id="username" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254} className="mt-2 h-12" /></div>
          <div><label htmlFor="password" className="text-sm">Password</label>
            <div className="relative mt-2"><Input id="password" name="password" type={visible ? "text" : "password"} autoComplete="new-password" data-lpignore="true" required className="h-12 pr-12" />
              <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1 h-10 w-10" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff /> : <Eye />}</Button>
            </div></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="h-12 w-full"><LogIn /> {phase === "locating" ? "Checking location…" : busy ? "Signing in…" : "Log in"}</Button>
        </form>
        {phase === "locating" && <p role="status" className="mt-3 text-sm text-muted-foreground">Checking location… allow it if your browser asks.</p>}
        <Dialog open={needLocation} onOpenChange={(open) => { if (!open) cancelLocation(); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Location required to log in</DialogTitle>
              <DialogDescription>{LOCATION_DIALOG_BODY}</DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Turn on Location (GPS) in your device settings.</li>
              <li>In your browser, tap the lock or settings icon beside the address, open Permissions, and set Location to Allow for this site.</li>
              <li>Then press Try again.</li>
            </ul>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancelLocation}>Cancel</Button>
              <Button type="button" onClick={() => { void locateAndLogin(); }}>Try again</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Link to="/forgot-password" className="mt-5 inline-block text-sm text-muted-foreground hover:text-foreground">Forgot password?</Link>
        <p className="mt-8 border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground">Accounts are created by the admin team. <Link to="/contact" className="text-primary">Contact us</Link> if you need access.</p>
        <div className="mt-3 flex justify-end"><LocationDataAgreement /></div>
      </>}
    </main>
  </AccountFrame>;
}
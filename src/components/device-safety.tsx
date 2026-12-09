import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldAlert, LogOut, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EMERGENCY_PIN_PATTERN, PIN_PATTERN, PRIVACY_LOCK_HIDDEN_MS, PRIVACY_LOCK_IDLE_MS, SESSION_MAX_HOURS } from "@/lib/device-safety";

const UNLOCKED_KEY = "trs-privacy-unlocked";
function markPrivacyUnlocked() { sessionStorage.setItem(UNLOCKED_KEY, "1"); }
const PrivacyUnlockContext = createContext(markPrivacyUnlocked);
const pinStatusOptions = { queryKey: ["privacy-pin-status"], queryFn: async () => {
  const { data, error } = await supabase.rpc("privacy_pin_status");
  if (error) throw new Error("Unlock code status unavailable.");
  return Boolean(data);
} };

/** Hides the member portal behind the member's unlock code after reopen, idle or backgrounding. */
export function PrivacyLock({ children }: { children: ReactNode }) {
  const { data: hasPin } = useQuery(pinStatusOptions);
  const [locked, setLocked] = useState(() => typeof window !== "undefined" && !sessionStorage.getItem(UNLOCKED_KEY));
  const hiddenAt = useRef<number | null>(null);
  useEffect(() => {
    if (!hasPin) return;
    let idle = window.setTimeout(lock, PRIVACY_LOCK_IDLE_MS);
    function lock() { sessionStorage.removeItem(UNLOCKED_KEY); setLocked(true); }
    function activity() { window.clearTimeout(idle); idle = window.setTimeout(lock, PRIVACY_LOCK_IDLE_MS); }
    function visibility() {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current >= PRIVACY_LOCK_HIDDEN_MS) lock();
    }
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener("visibilitychange", visibility);
    return () => { window.clearTimeout(idle); events.forEach((e) => window.removeEventListener(e, activity)); document.removeEventListener("visibilitychange", visibility); };
  }, [hasPin]);
  if (hasPin === undefined) return null;
  function unlock() { markPrivacyUnlocked(); setLocked(false); }
  if (!hasPin || !locked) return <PrivacyUnlockContext value={unlock}>{children}</PrivacyUnlockContext>;
  return <UnlockScreen onUnlock={unlock} />;
}

function UnlockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const { data, error: rpcError } = await supabase.rpc("verify_privacy_pin", { _pin: code });
    setBusy(false); setCode("");
    if (!rpcError && data === "ok") return onUnlock();
    setError("Incorrect code.");
  }
  return <div className="fixed inset-0 z-[100] grid place-items-center bg-background px-6">
    <form onSubmit={submit} className="w-full max-w-xs text-center">
      <Lock className="mx-auto h-10 w-10 text-primary" />
      <h1 className="mt-4 font-display text-2xl">Enter your code</h1>
      <Input aria-label="Unlock code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" type="password" autoComplete="off" autoFocus className="mt-6 h-14 text-center text-2xl tracking-[0.5em]" />
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || code.length < 4} className="mt-5 h-12 w-full">Unlock</Button>
    </form>
  </div>;
}

/** Account settings: unlock/panic codes, self-lock and sign out everywhere. */
export function DeviceSafetySettings() {
  const client = useQueryClient();
  const unlock = useContext(PrivacyUnlockContext);
  const { data: hasPin } = useQuery(pinStatusOptions);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || hasPin === undefined) return;
    const form = e.currentTarget;
    const f = new FormData(form); setErr(""); setMsg("");
    const remove = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "remove";
    const pin = String(f.get("pin") ?? ""), panic = String(f.get("panic") ?? "");
    if (!remove && !PIN_PATTERN.test(pin)) return setErr("Unlock code must be 4 to 8 digits.");
    if (!remove && !EMERGENCY_PIN_PATTERN.test(panic)) return setErr("Emergency PIN must be 6 to 8 digits.");
    if (!remove && pin === panic) return setErr("The emergency PIN must be different from the unlock code.");
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_privacy_pin", { _current: String(f.get("current") ?? ""), _pin: remove ? (null as unknown as string) : pin, _panic: remove ? (null as unknown as string) : panic });
      if (error) return setErr(error.message || "Could not save your codes.");
      if (!remove) unlock();
      form.reset(); setMsg(remove ? "Unlock code removed." : "Codes saved.");
      client.setQueryData(pinStatusOptions.queryKey, !remove);
      void client.invalidateQueries({ queryKey: pinStatusOptions.queryKey });
    } catch { setErr("Could not save your codes. Please try again."); }
    finally { setBusy(false); }
  }
  async function lockAccount() {
    if (!window.confirm("Lock your account now? Every device is signed out and an admin must unlock it.")) return;
    const { error } = await supabase.rpc("lock_my_account");
    if (error) return setErr("Could not lock your account.");
    client.clear(); await supabase.auth.signOut({ scope: "local" }); window.location.assign("/auth");
  }
  async function signOutEverywhere() {
    client.clear(); await supabase.auth.signOut({ scope: "global" }); window.location.assign("/auth");
  }
  return <section className="rounded-lg border border-border p-5">
    <h2 className="flex items-center gap-2 font-display text-xl"><ShieldAlert className="shrink-0 text-primary" />Device safety</h2>
    <p className="mt-2 text-sm text-muted-foreground"><strong>Unlock code:</strong> opens this device. <strong>Emergency PIN:</strong> locks your account.</p>
    <p className="mt-2 text-sm text-muted-foreground">Use the same emergency PIN on the unlock screen, or with your username in the login password box on another device. It looks like a wrong code, but locks your account until an admin unlocks it.</p>
    <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">When your device locks</summary><p className="mt-2">The portal hides when reopened, after 5 idle minutes, or after a minute in the background. Five wrong codes on the device unlock screen also lock your account; wrong login guesses do not. Sign-ins end after {SESSION_MAX_HOURS} hours.</p></details>
    <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-3">
      {hasPin && <label className="text-sm">Current unlock code<Input name="current" type="password" inputMode="numeric" autoComplete="off" className="mt-1" /></label>}
      <label className="text-sm">{hasPin ? "New unlock code" : "Unlock code"}<Input aria-label={hasPin ? "New unlock code" : "Unlock code"} name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} className="mt-1" /><span className="mt-1 block text-xs text-muted-foreground">4–8 digits · Opens this device</span></label>
      <label className="text-sm">Emergency PIN<Input aria-label="Emergency PIN" name="panic" type="password" inputMode="numeric" autoComplete="off" maxLength={8} className="mt-1" /><span className="mt-1 block text-xs text-muted-foreground">6–8 digits · Locks from either screen</span></label>
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" value="save" disabled={busy || hasPin === undefined}><KeyRound />Save codes</Button>
        {hasPin && <Button type="submit" value="remove" variant="outline" disabled={busy}>Remove unlock code</Button>}
      </div>
    </form>
    {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
    {msg && <p className="mt-3 text-sm text-primary">{msg}</p>}
    <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
      <Button variant="outline" onClick={signOutEverywhere}><LogOut />Sign out all devices</Button>
      <Button variant="destructive" onClick={lockAccount}><Lock />Lock my account</Button>
    </div>
    {hasPin && <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Already have a shorter emergency code?</summary><p className="mt-2">It still works on this device's unlock screen. Save a 6–8 digit emergency PIN to use it from login too.</p></details>}
  </section>;
}

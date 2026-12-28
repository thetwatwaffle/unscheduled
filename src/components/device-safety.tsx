import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldAlert, LogOut, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deviceUnlockOptions, renewDeviceUnlock, type DeviceUnlockStatus } from "@/lib/device-unlock";
import { Button } from "@/components/ui/button";
import { PasskeySettings, PasskeyUnlock } from "@/components/unlock-passkeys";
import { Input } from "@/components/ui/input";
import { useInVoiceCall } from "@/lib/voice-in-call";
import { EMERGENCY_PIN_PATTERN, PIN_PATTERN, PRIVACY_LOCK_AFTER_MS, PRIVACY_RENEW_EVERY_MS, PRIVACY_VOICE_RENEW_EVERY_MS, SESSION_MAX_HOURS } from "@/lib/device-safety";

const PrivacyUnlockContext = createContext<() => Promise<void>>(async () => {});
const pinStatusOptions = { queryKey: ["privacy-pin-status"], queryFn: async () => {
  const { data, error } = await supabase.rpc("privacy_pin_status");
  if (error) throw new Error("Unlock code status unavailable.");
  return Boolean(data);
} };

/** Server status, not browser storage, decides whether the signed-in device is unlocked. */
export function PrivacyLock({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const status = useQuery(deviceUnlockOptions);
  const [locked, setLocked] = useState(false);
  const inVoice = useInVoiceCall();
  const hiddenAt = useRef<number | null>(null);
  const locking = useRef(false);
  const lastRenew = useRef(0);
  const renewing = useRef<Promise<void> | null>(null);
  const clearPrivateData = useCallback(async () => {
    await client.cancelQueries({ predicate: q => q.queryKey[0] !== "privacy-unlock-status" && q.queryKey[0] !== "privacy-pin-status" });
    client.removeQueries({ predicate: q => q.queryKey[0] !== "privacy-unlock-status" && q.queryKey[0] !== "privacy-pin-status" });
  }, [client]);
  const lock = useCallback(async () => {
    if (locking.current) return;
    locking.current = true;
    setLocked(true);
    client.setQueryData<DeviceUnlockStatus>(deviceUnlockOptions.queryKey, old => old ? { ...old, unlocked: false, remainingMs: 0 } : old);
    await clearPrivateData();
    try {
      const result = await supabase.rpc("lock_privacy_session");
      if (result.error) throw new Error("Device lock unavailable.");
    } catch {
      // Offline clients hide immediately; the server's non-renewable grant still expires.
      // Keep the local screen locked even if an unrevoked grant is seen on a later poll.
    } finally { locking.current = false; }
  }, [clearPrivateData, client]);
  const unlock = useCallback(async () => {
    const fresh = await client.fetchQuery(deviceUnlockOptions);
    if (fresh.hasPin && !fresh.unlocked) throw new Error("Unlock code status unavailable.");
    client.setQueryData(["privacy-pin-status"], fresh.hasPin);
    setLocked(false);
  }, [client]);
  // Using TRS extends the server's unlock; it never unlocks, and a failed attempt leaves the next status check to decide.
  const renew = useCallback(() => {
    if (renewing.current) return renewing.current;
    lastRenew.current = Date.now();
    const request = (async () => {
      // A poll started before renewal must not overwrite the newer server answer.
      await client.cancelQueries({ queryKey: deviceUnlockOptions.queryKey });
      try { client.setQueryData(deviceUnlockOptions.queryKey, await renewDeviceUnlock()); } catch { /* offline: the unlock simply runs out */ }
    })();
    renewing.current = request;
    void request.finally(() => { renewing.current = null; });
    return request;
  }, [client]);
  useEffect(() => {
    if (!status.data?.hasPin || !status.data.unlocked || locked) return;
    // A voice chat is use of TRS: nothing counts as idle or away until the call ends, and the server's unlock is kept alive.
    if (inVoice) {
      void renew();
      const keep = window.setInterval(() => { void renew(); }, PRIVACY_VOICE_RENEW_EVERY_MS);
      return () => window.clearInterval(keep);
    }
    // After a call (or at the start), time away is counted from now if the page is already off screen.
    hiddenAt.current = document.hidden ? Date.now() : null;
    let idle = window.setTimeout(() => { void lock(); }, PRIVACY_LOCK_AFTER_MS);
    let trailingRenew: number | undefined;
    function activity() {
      if (document.hidden) return;
      window.clearTimeout(idle); idle = window.setTimeout(() => { void lock(); }, PRIVACY_LOCK_AFTER_MS);
      if (Date.now() - lastRenew.current >= PRIVACY_RENEW_EVERY_MS) void renew();
      else {
        window.clearTimeout(trailingRenew);
        trailingRenew = window.setTimeout(() => { if (!document.hidden) void renew(); }, PRIVACY_RENEW_EVERY_MS - (Date.now() - lastRenew.current));
      }
    }
    // Switching apps keeps the page and everything typed on it; only a long absence asks for the code again.
    function visibility() {
      if (document.hidden) {
        hiddenAt.current = Date.now();
        // Away time starts now, not at an older click on the page.
        window.clearTimeout(idle); window.clearTimeout(trailingRenew);
        idle = window.setTimeout(() => { void lock(); }, PRIVACY_LOCK_AFTER_MS);
        void renew();
      }
      else if (hiddenAt.current !== null) {
        const away = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        if (away >= PRIVACY_LOCK_AFTER_MS) void lock(); else activity();
      }
    }
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach(e => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener("visibilitychange", visibility);
    return () => { window.clearTimeout(idle); window.clearTimeout(trailingRenew); events.forEach(e => window.removeEventListener(e, activity)); document.removeEventListener("visibilitychange", visibility); };
  }, [status.data?.hasPin, status.data?.unlocked, locked, inVoice, lock, renew]);
  useEffect(() => {
    if (!status.data?.hasPin || !status.data.unlocked || locked) return;
    // Polls may update the remaining lifetime but must never reset the idle timer.
    const expiry = window.setTimeout(() => {
      void (async () => {
        // A renewal or another tab may have extended this grant since the timer was set.
        if (renewing.current) await renewing.current;
        try {
          const fresh = await client.fetchQuery(deviceUnlockOptions);
          if (fresh.hasPin && !fresh.unlocked) await lock();
        } catch { await lock(); }
      })();
    }, Math.max(0, status.data.remainingMs - (Date.now() - status.dataUpdatedAt)));
    return () => window.clearTimeout(expiry);
  }, [status.data?.hasPin, status.data?.unlocked, status.data?.remainingMs, status.dataUpdatedAt, locked, lock, client]);
  useEffect(() => {
    // One failed check must not throw away an open page; with no answer at all, nothing private is shown.
    if ((status.isError && !status.data) || (status.data?.hasPin && !status.data.unlocked)) void clearPrivateData();
  }, [status.isError, status.data, clearPrivateData]);
  if (status.isError && !status.data) return <div className="fixed inset-0 z-[100] grid place-items-center bg-background px-6"><div className="text-center"><p role="alert" className="text-sm text-destructive">Unlock code status unavailable.</p><Button variant="outline" className="mt-4" onClick={() => { void status.refetch(); }}>Try again</Button></div></div>;
  if (!status.data) return null;
  if (status.data.hasPin && (locked || !status.data.unlocked)) return <UnlockScreen onUnlock={unlock} />;
  return <PrivacyUnlockContext value={unlock}>{children}</PrivacyUnlockContext>;
}

function UnlockScreen({ onUnlock }: { onUnlock: () => Promise<void> }) {
  const [code, setCode] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setError("");
    try {
      const { data, error: rpcError } = await supabase.rpc("verify_privacy_pin", { _pin: code });
      if (!rpcError && data === "ok") { await onUnlock(); return; }
      setError("Incorrect code.");
    } catch { setError("Could not unlock this device. Please try again."); }
    finally { setBusy(false); setCode(""); }
  }
  return <div className="fixed inset-0 z-[100] grid place-items-center bg-background px-6">
    <form onSubmit={submit} className="w-full max-w-xs text-center">
      <Lock className="mx-auto h-10 w-10 text-primary" />
      <h1 className="mt-4 font-display text-2xl">Enter your code</h1>
      <Input aria-required aria-label="Unlock code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" type="password" autoComplete="off" autoFocus className="mt-6 h-14 text-center text-2xl tracking-[0.5em]" />
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || code.length < 4} className="mt-5 h-12 w-full">Unlock</Button>
      <PasskeyUnlock onUnlock={onUnlock} disabled={busy} />
    </form>
  </div>;
}

/** Account settings: unlock/panic codes, self-lock and sign out everywhere. */
export function DeviceSafetySettings() {
  const client = useQueryClient();
  const unlock = useContext(PrivacyUnlockContext);
  const { data: hasPin } = useQuery(pinStatusOptions);
  const [passkeyVersion, setPasskeyVersion] = useState(0);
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
      if (!remove) await unlock();
      else await client.invalidateQueries({ queryKey: deviceUnlockOptions.queryKey });
      form.reset(); setMsg(remove ? "Unlock code removed." : "Codes saved.");
      setPasskeyVersion(version => version + 1);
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
  return <section id="device-safety" className="scroll-mt-24 rounded-lg border border-border p-5">
    <h2 className="flex items-center gap-2 font-display text-xl"><ShieldAlert className="shrink-0 text-primary" />Device safety</h2>
    <p className="mt-2 text-sm text-muted-foreground"><strong>Unlock code:</strong> opens this device. <strong>Emergency PIN:</strong> locks your account.</p>
    <p className="mt-2 text-sm text-muted-foreground">Use the same emergency PIN on the unlock screen, or with your username in the login password box on another device. It looks like a wrong code, but locks your account until an admin unlocks it.</p>
    <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">When your device locks</summary><p className="mt-2">The portal asks for your code when you reopen your browser, or after 20 minutes away or idle. Switching to another app for less than that keeps you unlocked and your page as you left it. Five wrong codes on the device unlock screen also lock your account; wrong login guesses do not. Sign-ins end after {SESSION_MAX_HOURS} hours.</p></details>
    <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-3">
      {hasPin && <label className="text-sm">Current unlock code<Input aria-required name="current" type="password" inputMode="numeric" autoComplete="off" className="mt-1" /></label>}
      <label className="text-sm">{hasPin ? "New unlock code" : "Unlock code"}<Input aria-required aria-label={hasPin ? "New unlock code" : "Unlock code"} name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} className="mt-1" /><span className="mt-1 block text-xs text-muted-foreground">4–8 digits · Opens this device</span></label>
      <label className="text-sm">Emergency PIN<Input aria-required aria-label="Emergency PIN" name="panic" type="password" inputMode="numeric" autoComplete="off" maxLength={8} className="mt-1" /><span className="mt-1 block text-xs text-muted-foreground">6–8 digits · Locks from either screen</span></label>
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" value="save" disabled={busy || hasPin === undefined}><KeyRound />Save codes</Button>
        {hasPin && <Button type="submit" value="remove" variant="outline" disabled={busy}>Remove unlock code</Button>}
      </div>
    </form>
    {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
    {msg && <p className="mt-3 text-sm text-primary">{msg}</p>}
    <PasskeySettings key={passkeyVersion} hasPin={hasPin === true} />
    <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
      <Button variant="outline" onClick={signOutEverywhere}><LogOut />Sign out all devices</Button>
      <Button variant="destructive" onClick={lockAccount}><Lock />Lock my account</Button>
    </div>
    {hasPin && <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Already have a shorter emergency code?</summary><p className="mt-2">It still works on this device's unlock screen. Save a 6–8 digit emergency PIN to use it from login too.</p></details>}
  </section>;
}

import { useEffect, useState } from "react";
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useServerFn } from "@tanstack/react-start";
import { Fingerprint } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PASSKEY_ERROR } from "@/lib/unlock-passkeys";
import { getUnlockPasskeyStatus, registerUnlockPasskeyOptions, verifyUnlockPasskeyRegistration, authenticateUnlockPasskeyOptions, verifyUnlockPasskeyAuthentication, removeUnlockPasskeys } from "@/lib/unlock-passkeys.functions";

function usePasskeySupport() {
  const [supported, setSupported] = useState(false);
  useEffect(() => { let live = true; void import("@simplewebauthn/browser").then(async s => { const supported = s.browserSupportsWebAuthn() && await s.platformAuthenticatorIsAvailable(); if (live) setSupported(supported); }).catch(() => {}); return () => { live = false; }; }, []);
  return supported;
}
export function PasskeyUnlock({ onUnlock, disabled }: { onUnlock: () => Promise<void>; disabled: boolean }) {
  const supported = usePasskeySupport(); const status = useServerFn(getUnlockPasskeyStatus);
  const begin = useServerFn(authenticateUnlockPasskeyOptions), finish = useServerFn(verifyUnlockPasskeyAuthentication);
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { let live = true; if (supported) void status({ data: { origin: window.location.origin } }).then(s => { if (live) setEnabled(s.enabled); }).catch(() => {}); return () => { live = false; }; }, [supported, status]);
  async function unlock() {
    if (busy || disabled) return; setBusy(true); setError("");
    try {
      const origin = window.location.origin; const pending = await begin({ data: { origin } });
      const s = await import("@simplewebauthn/browser"); const response = await s.startAuthentication({ optionsJSON: JSON.parse(pending.optionsJSON) as PublicKeyCredentialRequestOptionsJSON });
      await finish({ data: { origin, id: pending.id, response } }); await onUnlock();
    } catch { setError(PASSKEY_ERROR); } finally { setBusy(false); }
  }
  if (!supported || !enabled) return null;
  return <div className="mt-3"><Button type="button" variant="outline" className="h-12 w-full" disabled={busy || disabled} onClick={unlock}><Fingerprint />{busy ? "Verifying…" : "Use device verification"}</Button>{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}</div>;
}
export function PasskeySettings({ hasPin }: { hasPin: boolean }) {
  const supported = usePasskeySupport(); const status = useServerFn(getUnlockPasskeyStatus);
  const begin = useServerFn(registerUnlockPasskeyOptions), finish = useServerFn(verifyUnlockPasskeyRegistration), remove = useServerFn(removeUnlockPasskeys);
  const [enabled, setEnabled] = useState(false), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  useEffect(() => { let live = true; if (supported && hasPin) void status({ data: { origin: window.location.origin } }).then(s => { if (live) setEnabled(s.enabled); }).catch(() => {}); return () => { live = false; }; }, [supported, hasPin, status]);
  async function update(removing: boolean) {
    if (busy) return; setBusy(true); setMessage(""); setError("");
    try {
      const origin = window.location.origin;
      if (removing) { await remove({ data: { origin, code } }); setEnabled(false); setMessage("Device verification removed for this website address."); }
      else {
        const pending = await begin({ data: { origin, code } }); const s = await import("@simplewebauthn/browser");
        const response = await s.startRegistration({ optionsJSON: JSON.parse(pending.optionsJSON) as PublicKeyCredentialCreationOptionsJSON });
        await finish({ data: { origin, id: pending.id, response } }); setEnabled(true); setMessage("Device verification is ready. Your unlock code still works.");
      }
    } catch { setError(PASSKEY_ERROR); } finally { setBusy(false); setCode(""); }
  }
  return <div className="mt-5 border-t border-border pt-4"><h3 className="font-medium">Optional device verification</h3><p className="mt-2 text-sm text-muted-foreground">Use a passkey instead of typing your unlock code. Your device may use fingerprint, face recognition, or its PIN. TRS never receives your biometric data. Your unlock code and emergency PIN stay available.</p><p className="mt-2 text-xs text-muted-foreground">Changing or removing your codes removes registered passkeys. Set them up again afterward. Your device provider may sync passkeys to your other devices.</p>
    {!hasPin ? <p className="mt-2 text-sm text-muted-foreground">Save your unlock and emergency codes first.</p> : !supported ? <p className="mt-2 text-sm text-muted-foreground">Device verification is unavailable in this browser. Your unlock code still works.</p> : <><p className="mt-2 text-xs text-muted-foreground">{enabled ? "Enabled for this website address." : "Set up a passkey on this website address. It is not a new sign-in method."}</p><label className="mt-3 block text-sm">Confirm unlock code<Input aria-label="Confirm unlock code for device verification" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} className="mt-1 max-w-xs" /></label><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy || code.length < 4} onClick={() => update(false)}><Fingerprint />{enabled ? "Add another passkey" : "Set up device verification"}</Button>{enabled && <Button type="button" variant="outline" disabled={busy || code.length < 4} onClick={() => update(true)}>Remove device verification</Button>}</div></>}
    {message && <p className="mt-3 text-sm text-primary">{message}</p>}{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </div>;
}
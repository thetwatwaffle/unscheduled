import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, KeyRound, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PassphraseInput } from "@/components/passphrase-input";
import { supabase } from "@/integrations/supabase/client";
import { hintRevealsPassphrase, passphraseStrength, type PassphraseStrength } from "@/lib/pgp-hint";
import { registerPgpKeys } from "@/lib/pgp.functions";
import { generatePgpKeys, unlockPgpKey } from "@/lib/pgp-crypto";
import { pgpBackupOptions, pgpPublicOptions, downloadPgpFile } from "@/lib/pgp-queries";

export function PgpSettings({ userId, name }: { userId: string; name: string }) {
  const { data: keys, error: keysError } = useQuery(pgpPublicOptions);
  const { data: backup, error: backupError } = useQuery(pgpBackupOptions(userId));
  const own = keys?.find(k => k.user_id === userId);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [strength, setStrength] = useState<PassphraseStrength | null>(null);
  const save = useServerFn(registerPgpKeys); const client = useQueryClient();
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const passphrase = String(data.get("passphrase") ?? "");
    if (passphrase !== data.get("confirm")) return setError("Chat passphrases do not match.");
    const hint = String(data.get("hint") ?? "").trim();
    if (hintRevealsPassphrase(hint, passphrase)) return setError("Your hint must not contain your passphrase or any word from it.");
    setBusy(true); setError("");
    try {
      const pair = await generatePgpKeys(name, passphrase);
      await save({ data: pair }); form.reset(); setStrength(null);
      if (hint) await supabase.rpc("set_pgp_passphrase_hint", { _hint: hint });
      await Promise.all([client.invalidateQueries({ queryKey: pgpPublicOptions.queryKey }), client.invalidateQueries({ queryKey: pgpBackupOptions(userId).queryKey })]);
    } catch (err) { setError(err instanceof Error ? err.message : "Keys could not be created."); }
    finally { setBusy(false); }
  }
  return <section id="pgp" className="mt-10 scroll-mt-24 border-t border-border pt-8">
    <h2 className="flex items-center gap-3 font-display text-2xl"><KeyRound className="text-primary" />PGP chat keys</h2>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Your private key is backed up here encrypted with your separate chat passphrase. Keep that passphrase safe: staff cannot recover it. Clearing site data does not delete this backup. PGP does not provide forward secrecy: a stolen private key can expose past messages.</p>
    {(keysError || backupError) ? <p role="alert" className="mt-4 text-destructive">PGP keys could not be loaded. Refresh before creating keys.</p> : keys === undefined || backup === undefined ? <p className="mt-4 text-muted-foreground">Loading keys…</p> : own ? <div className="mt-5 space-y-4">
      <p className="break-all font-mono text-xs text-muted-foreground">Fingerprint: {own.fingerprint}</p>
      {backup && <HintEditor userId={userId} hint={backup.passphrase_hint} encryptedKey={backup.encrypted_private_key} fingerprint={own.fingerprint} />}
      <div className="flex flex-wrap gap-3"><Button variant="outline" onClick={() => downloadPgpFile(own.public_key, "trs-pgp-public.asc")}><Download />Public key</Button><Button variant="outline" disabled={!backup} onClick={() => { if (backup) downloadPgpFile(backup.encrypted_private_key, "trs-pgp-encrypted-private.asc"); }}><Download />Encrypted private key</Button><Button asChild><Link to="/pgp-messages"><MessageCircle />PGP messages</Link></Button></div>
    </div> : <form onSubmit={create} onInput={event => { const field = event.currentTarget.elements.namedItem("passphrase"); if (field instanceof HTMLInputElement) setStrength(field.value ? passphraseStrength(field.value) : null); }} onReset={() => setStrength(null)} className="mt-5 max-w-lg space-y-4">
      <label className="block text-sm">Chat passphrase<PassphraseInput label="Chat passphrase" name="passphrase" autoComplete="new-password" required minLength={12} maxLength={256} className="mt-2" /></label>
      <StrengthNote strength={strength} />
      <label className="block text-sm">Confirm chat passphrase<PassphraseInput label="Confirm chat passphrase" name="confirm" autoComplete="new-password" required minLength={12} maxLength={256} className="mt-2" /></label>
      <label className="block text-sm">Passphrase hint <span className="text-muted-foreground">(optional, only you see it)</span><Input name="hint" maxLength={120} autoComplete="off" className="mt-2" /></label>
      <Button type="submit" disabled={busy}><KeyRound />{busy ? "Creating keys…" : "Create PGP keys"}</Button>
      <Button type="reset" variant="ghost" disabled={busy}>Discard</Button>
    </form>}
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
  </section>;
}

export function PgpPublicKey({ userId }: { userId: string }) {
  const { data: keys } = useQuery(pgpPublicOptions); const key = keys?.find(k => k.user_id === userId);
  if (!key) return null;
  return <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-xl">PGP public key</h2><p className="mt-3 break-all font-mono text-xs text-muted-foreground">{key.fingerprint}</p><details className="mt-4"><summary className="cursor-pointer text-sm">View public key</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{key.public_key}</pre></details><Button variant="outline" className="mt-4" onClick={() => downloadPgpFile(key.public_key, "trs-member-public.asc")}><Download />Download public key</Button></section>;
}

function StrengthNote({ strength }: { strength: PassphraseStrength | null }) {
  if (!strength) return <p className="text-xs text-muted-foreground">Tip: a long phrase of 4 or more unrelated words is strong and easy to remember. Staff can't recover it.</p>;
  const label = { weak: "Weak", fair: "Fair", strong: "Strong" }[strength.level];
  return <div aria-live="polite" className="text-xs text-muted-foreground"><p>Strength: <span className={strength.level === "weak" ? "text-destructive" : "text-foreground"}>{label}</span></p>{strength.tips.length > 0 && <ul className="mt-1 list-disc pl-5">{strength.tips.map(t => <li key={t}>{t}</li>)}</ul>}</div>;
}

function HintEditor({ userId, hint, encryptedKey, fingerprint }: { userId: string; hint: string | null; encryptedKey: string; fingerprint: string }) {
  const client = useQueryClient(); const [status, setStatus] = useState(""); const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setStatus("");
    const form = event.currentTarget; const data = new FormData(form);
    const next = String(data.get("hint") ?? "").trim(); const passphrase = String(data.get("passphrase") ?? "");
    const field = form.elements.namedItem("passphrase"); if (field instanceof HTMLInputElement) field.value = "";
    setBusy(true);
    try {
      if (next) {
        if (!passphrase) return setStatus("Enter your chat passphrase so we can check the hint doesn't give it away. It is not saved or sent.");
        try { await unlockPgpKey(encryptedKey, passphrase, fingerprint); } catch (err) { return setStatus(err instanceof Error ? err.message : "That chat passphrase was not accepted."); }
        if (hintRevealsPassphrase(next, passphrase)) return setStatus("Your hint must not contain your passphrase or any word from it.");
      }
      const { error } = await supabase.rpc("set_pgp_passphrase_hint", { _hint: next });
      if (error) return setStatus("Hint could not be saved.");
      setStatus(next ? "Hint saved." : "Hint removed."); await client.invalidateQueries({ queryKey: pgpBackupOptions(userId).queryKey });
    } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="max-w-lg space-y-2"><label className="block text-sm">Passphrase hint <span className="text-muted-foreground">(only you see it; never type the passphrase or words from it)</span><Input name="hint" defaultValue={hint ?? ""} maxLength={120} autoComplete="off" className="mt-2" /></label><label className="block text-sm">Current chat passphrase <span className="text-muted-foreground">(needed to change the hint; checked on this device only, never saved)</span><PassphraseInput label="Current chat passphrase" name="passphrase" autoComplete="off" className="mt-2" /></label><Button type="submit" variant="outline" size="sm" disabled={busy}>{busy ? "Checking…" : "Save hint"}</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</form>;
}

import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, KeyRound, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PassphraseInput } from "@/components/passphrase-input";
import { supabase } from "@/integrations/supabase/client";
import { hintRevealsPassphrase } from "@/lib/pgp-hint";
import { registerPgpKeys } from "@/lib/pgp.functions";
import { generatePgpKeys } from "@/lib/pgp-crypto";
import { pgpBackupOptions, pgpPublicOptions, downloadPgpFile } from "@/lib/pgp-queries";

export function PgpSettings({ userId, name }: { userId: string; name: string }) {
  const { data: keys, error: keysError } = useQuery(pgpPublicOptions);
  const { data: backup, error: backupError } = useQuery(pgpBackupOptions(userId));
  const own = keys?.find(k => k.user_id === userId);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const save = useServerFn(registerPgpKeys); const client = useQueryClient();
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const passphrase = String(data.get("passphrase") ?? "");
    if (passphrase !== data.get("confirm")) return setError("Chat passphrases do not match.");
    const hint = String(data.get("hint") ?? "").trim();
    if (hintRevealsPassphrase(hint, passphrase)) return setError("Your hint must not contain your passphrase.");
    setBusy(true); setError("");
    try {
      const pair = await generatePgpKeys(name, passphrase);
      await save({ data: pair }); form.reset();
      if (hint) await supabase.rpc("set_pgp_passphrase_hint", { _hint: hint });
      await Promise.all([client.invalidateQueries({ queryKey: pgpPublicOptions.queryKey }), client.invalidateQueries({ queryKey: pgpBackupOptions(userId).queryKey })]);
    } catch (err) { setError(err instanceof Error ? err.message : "Keys could not be created."); }
    finally { setBusy(false); }
  }
  return <section className="mt-10 border-t border-border pt-8">
    <h2 className="flex items-center gap-3 font-display text-2xl"><KeyRound className="text-primary" />PGP chat keys</h2>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Your private key is backed up here encrypted with your separate chat passphrase. Keep that passphrase safe: staff cannot recover it. Clearing site data does not delete this backup. PGP does not provide forward secrecy: a stolen private key can expose past messages.</p>
    {(keysError || backupError) ? <p role="alert" className="mt-4 text-destructive">PGP keys could not be loaded. Refresh before creating keys.</p> : keys === undefined || backup === undefined ? <p className="mt-4 text-muted-foreground">Loading keys…</p> : own ? <div className="mt-5 space-y-4">
      <p className="break-all font-mono text-xs text-muted-foreground">Fingerprint: {own.fingerprint}</p>
      {backup && <HintEditor userId={userId} hint={backup.passphrase_hint} />}
      <div className="flex flex-wrap gap-3"><Button variant="outline" onClick={() => downloadPgpFile(own.public_key, "trs-pgp-public.asc")}><Download />Public key</Button><Button variant="outline" disabled={!backup} onClick={() => { if (backup) downloadPgpFile(backup.encrypted_private_key, "trs-pgp-encrypted-private.asc"); }}><Download />Encrypted private key</Button><Button asChild><Link to="/pgp-messages"><MessageCircle />PGP messages</Link></Button></div>
    </div> : <form onSubmit={create} className="mt-5 max-w-lg space-y-4">
      <label className="block text-sm">Chat passphrase<PassphraseInput label="Chat passphrase" name="passphrase" autoComplete="new-password" required minLength={12} maxLength={256} className="mt-2" /></label>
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

function HintEditor({ userId, hint }: { userId: string; hint: string | null }) {
  const client = useQueryClient(); const [status, setStatus] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setStatus("");
    const { error } = await supabase.rpc("set_pgp_passphrase_hint", { _hint: String(new FormData(event.currentTarget).get("hint") ?? "") });
    if (error) return setStatus("Hint could not be saved.");
    setStatus("Hint saved."); await client.invalidateQueries({ queryKey: pgpBackupOptions(userId).queryKey });
  }
  return <form onSubmit={save} className="max-w-lg space-y-2"><label className="block text-sm">Passphrase hint <span className="text-muted-foreground">(only you see it; never type the passphrase itself)</span><Input name="hint" defaultValue={hint ?? ""} maxLength={120} autoComplete="off" className="mt-2" /></label><Button type="submit" variant="outline" size="sm">Save hint</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</form>;
}

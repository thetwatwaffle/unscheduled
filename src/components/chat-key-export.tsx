import { useState, type FormEvent } from "react";
import type { MatrixClient } from "matrix-js-sdk";
import { Download, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { keyExportSchema } from "@/lib/chat-key-export";

export function ChatKeyExport({ client }: { client: MatrixClient | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function exportKeys(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setStatus("");
    const form = event.currentTarget;
    const values = new FormData(form);
    const parsed = keyExportSchema.safeParse({ passphrase: values.get("passphrase"), confirmation: values.get("confirmation") });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your export password."); return; }
    const cryptoApi = client?.getCrypto();
    if (!cryptoApi) { setError("Private messages must be connected before exporting your keys."); return; }
    setBusy(true);
    try {
      const keysJson = await cryptoApi.exportRoomKeysAsJson();
      const { encryptChatKeyExport } = await import("@/lib/chat-key-export");
      const encrypted = await encryptChatKeyExport(keysJson, parsed.data.passphrase);
      const url = URL.createObjectURL(new Blob([encrypted], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = `trs-private-message-keys-${new Date().toISOString().slice(0, 10)}.txt`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      form.reset(); setStatus("Encrypted key backup downloaded. Keep the file and its password safe and separate.");
    } catch (cause) { setError(cause instanceof Error && cause.message.startsWith("No private-message keys") ? cause.message : "Your keys could not be exported. No unencrypted file was downloaded."); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); setError(""); setStatus(""); } }}>
    <DialogTrigger asChild><Button variant="outline" size="sm" className="mt-4" disabled={!client}><Download />Export message keys</Button></DialogTrigger>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle className="flex items-center gap-2"><Lock className="h-5 w-5 text-primary" />Export private-message keys</DialogTitle><DialogDescription>Only message-decryption keys held by your current browser are included. This is not a wallet backup or a chat account password.</DialogDescription></DialogHeader>
      <p className="text-sm leading-6 text-muted-foreground">Anyone with this backup and its password can read the messages it unlocks. Your export password is separate from your login password. TRS cannot recover it.</p>
      <form onSubmit={exportKeys} className="space-y-4">
        <div><label htmlFor="key-export-password" className="text-sm">Export password</label><Input id="key-export-password" name="passphrase" type="password" autoComplete="new-password" required minLength={12} maxLength={256} disabled={busy} className="mt-2" /></div>
        <div><label htmlFor="key-export-confirm" className="text-sm">Confirm export password</label><Input id="key-export-confirm" name="confirmation" type="password" autoComplete="new-password" required disabled={busy} className="mt-2" /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {status && <p role="status" className="text-sm text-primary">{status}</p>}
        <Button type="submit" disabled={busy}><Download />{busy ? "Encrypting…" : "Download encrypted backup"}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
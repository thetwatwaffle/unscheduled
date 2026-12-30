import { MemberBadges } from "@/components/member-badges";
import { PassphraseInput } from "@/components/passphrase-input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lock, Send, KeyRound } from "lucide-react";
import { usePgpSession } from "@/components/pgp-session";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { myAccountOptions } from "@/lib/account-queries";
import { memberProfilesOptions } from "@/lib/member-profile-queries";
import { pgpPublicOptions, pgpBackupOptions, pgpMessagesOptions } from "@/lib/pgp-queries";
import { unlockPgpKey, encryptPgpMessage, openPgpMessageRow, pgpErrorMessage } from "@/lib/pgp-crypto";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/pgp-messages")({
  head: () => ({ meta: [{ title: "PGP Messages — The Reference Standard" }, { name: "description", content: "Encrypted PGP conversations for TRS members." }, { property: "og:title", content: "TRS PGP Messages" }, { property: "og:description", content: "Private passphrase-protected PGP messages for TRS members." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  loader: async ({ context }) => { const account = await context.queryClient.ensureQueryData(myAccountOptions); await Promise.all([context.queryClient.ensureQueryData(pgpPublicOptions), context.queryClient.ensureQueryData(pgpBackupOptions(account.id)), context.queryClient.ensureQueryData(memberProfilesOptions)]); },
  errorComponent: () => <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-12"><h1 className="font-display text-3xl">PGP messages couldn't load</h1><Button className="mt-6" onClick={() => window.location.reload()}>Try again</Button></main></AccountFrame>,
  component: PgpMessagesPage,
});

function PgpMessagesPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  return <PgpConversation key={account.id} userId={account.id} />;
}

function PgpConversation({ userId }: { userId: string }) {
  const { data: keys } = useSuspenseQuery(pgpPublicOptions);
  const { data: backup } = useSuspenseQuery(pgpBackupOptions(userId));
  const { data: members } = useSuspenseQuery(memberProfilesOptions);
  const { data: messages, error: loadError } = useQuery(pgpMessagesOptions(userId));
  const own = keys.find(k => k.user_id === userId);
  const { key, unlock: unlockKey, lock: lockKey, isKeyCurrent } = usePgpSession();
  const [recipient, setRecipient] = useState(""); const [draft, setDraft] = useState("");
  const [texts, setTexts] = useState<Record<string, { ok: boolean; text: string }>>({});
  const opened = useRef(new Map<string, { ok: boolean; text: string }>());
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const generation = useRef(0); const client = useQueryClient();
  const pending = useRef<{ id: string; text: string; recipient: string } | null>(null);
  const recipientKey = keys.find(k => k.user_id === recipient);
  const name = (id: string) => members.find(m => m.user_id === id)?.display_name ?? "Member";
  const lock = () => { lockKey(); generation.current++; opened.current.clear(); pending.current = null; setTexts({}); setDraft(""); setError(""); };
  useEffect(() => {
    opened.current.clear();
    if (key) return;
    generation.current++;
    pending.current = null;
    setTexts({});
    setDraft("");
    setError("");
  }, [key]);
  useEffect(() => () => { generation.current++; pending.current = null; opened.current.clear(); }, []);
  useEffect(() => {
    let cancelled = false; setTexts({});
    if (!key) return;
    const cache = opened.current;
    void Promise.all((messages ?? []).filter(m => (m.sender_id === userId && m.recipient_id === recipient) || (m.recipient_id === userId && m.sender_id === recipient)).map(async m => {
      const cacheKey = `${m.id}:${m.sender_id}:${m.recipient_id}:${keys.find(k => k.user_id === m.sender_id)?.fingerprint ?? ""}:${m.ciphertext}`;
      const hit = cache.get(cacheKey); if (hit) return [m.id, hit] as const;
      const result = await openPgpMessageRow(m, key, keys);
      const value = result.ok ? { ok: true, text: result.text } : { ok: false, text: result.reason };
      if (!cancelled && cache === opened.current) cache.set(cacheKey, value);
      return [m.id, value] as const;
    })).then(results => { if (!cancelled) setTexts(Object.fromEntries(results)); });
    return () => { cancelled = true; };
  }, [messages, key, keys, recipient, userId]);
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!backup || !own) return;
    const form = event.currentTarget; const passphrase = String(new FormData(form).get("passphrase") ?? ""); form.reset();
    const current = generation.current; setBusy(true); setError("");
    try { const unlocked = await unlockPgpKey(backup.encrypted_private_key, passphrase, own.fingerprint); if (generation.current === current) unlockKey(unlocked); }
    catch (err) { setError(err instanceof Error ? err.message : "PGP messages could not be unlocked. Your saved keys have not been changed."); }
    finally { setBusy(false); }
  }
  async function send(event: FormEvent) {
    event.preventDefault(); if (!key || !own || !recipientKey || !draft.trim()) return;
    const text = draft.trim(); const current = generation.current; setBusy(true); setError("");
    if (!pending.current || pending.current.text !== text || pending.current.recipient !== recipient) pending.current = { id: crypto.randomUUID(), text, recipient };
    const id = pending.current.id;
    try {
      const ciphertext = await encryptPgpMessage({ id, sender: userId, recipient, text }, key, { publicKey: recipientKey.public_key, fingerprint: recipientKey.fingerprint });
      if (generation.current !== current || !isKeyCurrent(key)) return;
      const { error: saveError } = await supabase.from("pgp_messages").insert({ id, sender_id: userId, recipient_id: recipient, ciphertext });
      if (saveError && saveError.code !== "23505") throw new Error("Message could not be sent. Your draft is kept; try again.");
      if (generation.current === current && isKeyCurrent(key)) { setDraft(""); pending.current = null; }
      await client.invalidateQueries({ queryKey: pgpMessagesOptions(userId).queryKey });
    } catch (err) { if (generation.current === current && isKeyCurrent(key)) setError(err instanceof Error && err.name !== "PgpError" ? err.message : `${pgpErrorMessage(err)} Your draft is kept.`); }
    finally { setBusy(false); }
  }
  const thread = (messages ?? []).filter(m => (m.sender_id === userId && m.recipient_id === recipient) || (m.recipient_id === userId && m.sender_id === recipient));
  return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-12">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="font-display text-3xl">PGP messages</h1><Button asChild variant="outline"><Link to="/account"><KeyRound />Key settings</Link></Button></div>
    <p className="mt-3 text-sm text-muted-foreground">End-to-end encrypted · Signed messages</p>
    {!own || !backup ? <div className="mt-8"><p className="text-muted-foreground">Create your PGP keys in Account settings first.</p><Button asChild className="mt-4"><Link to="/account">Set up PGP keys</Link></Button></div> : !key ? <form onSubmit={unlock} className="mt-8 max-w-md space-y-4"><label className="block text-sm">Chat passphrase<PassphraseInput label="Chat passphrase" name="passphrase" autoComplete="off" required className="mt-2" /></label>{backup.passphrase_hint && <p className="text-sm text-muted-foreground">Your hint: <span className="text-foreground">{backup.passphrase_hint}</span></p>}<Button type="submit" disabled={busy}><Lock />{busy ? "Unlocking…" : "Unlock PGP messages"}</Button></form> : <>
      <div className="mt-8 flex items-end gap-3"><label className="min-w-0 flex-1 text-sm">Conversation<select aria-label="Conversation" value={recipient} onChange={event => { setRecipient(event.target.value); setDraft(""); setError(""); }} className="mt-2 h-12 w-full min-w-0 rounded-md border border-input bg-background px-3 text-foreground"><option value="">Choose a member</option>{keys.filter(k => k.user_id !== userId).map(k => <option key={k.user_id} value={k.user_id}>{name(k.user_id)}</option>)}</select></label><Button variant="outline" aria-label="Lock PGP messages" title="Lock PGP messages" onClick={lock}><Lock /></Button></div>
      {recipientKey && <><p className="mt-3 break-all font-mono text-xs text-muted-foreground">{name(recipient)}<MemberBadges userId={recipient} /> · {recipientKey.fingerprint}</p><section aria-label="PGP conversation" className="mt-6 space-y-5 border-y border-border py-6">{thread.length === 0 && <p className="text-sm text-muted-foreground">No messages yet.</p>}{thread.map(m => <article key={m.id} className="border-l-2 border-primary pl-4"><p className="text-xs text-muted-foreground">{m.sender_id === userId ? "You" : name(m.sender_id)} · {new Date(m.created_at).toLocaleString()}</p>{texts[m.id] && !texts[m.id]!.ok ? <p role="note" className="mt-2 text-sm italic text-destructive">⚠ {texts[m.id]!.text}</p> : <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{texts[m.id]?.text ?? "Decrypting…"}</p>}</article>)}</section><form onSubmit={send} className="mt-6 space-y-3"><Textarea aria-label="PGP message" value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} required placeholder="Message" className="min-h-28" /><div className="flex justify-between gap-3"><span className="text-xs text-muted-foreground">{draft.length}/4000</span><Button type="submit" disabled={busy || !draft.trim()}><Send />{busy ? "Sending…" : "Send encrypted message"}</Button></div></form></>}
    </>}
    {(error || loadError) && <p role="alert" className="mt-4 text-sm text-destructive">{error || "Messages could not be loaded. Please refresh."}</p>}
  </main></AccountFrame>;
}
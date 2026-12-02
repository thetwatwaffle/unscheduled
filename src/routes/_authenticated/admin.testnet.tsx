import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Activity, ArrowLeft, RefreshCw, Sparkles } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { myAccountOptions } from "@/lib/account-queries";
import { analyzeTestnetProbe, getDiagnosticModels } from "@/lib/testnet-diagnostics.functions";
import { diagnosticEventSchema, diagnosticInputSchema, type DiagnosticModel } from "@/lib/testnet-diagnostics";

export const Route = createFileRoute("/_authenticated/admin/testnet")({
  head: () => ({ meta: [
    { title: "Testnet Node Diagnostics — The Reference Standard" },
    { name: "description", content: "Private TRS operator analysis of Monero testnet node connectivity and synchronization snapshots." },
    { property: "og:title", content: "TRS Testnet Node Diagnostics" },
    { property: "og:description", content: "Administrator-only testnet node status analysis for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    try { return { models: await getDiagnosticModels(), availabilityError: "" }; }
    catch { return { models: [], availabilityError: "Available AI models could not be loaded. Refresh to try again." }; }
  },
  component: TestnetDiagnosticsPage,
});

function TestnetDiagnosticsPage() {
  const initial = Route.useLoaderData();
  const [models, setModels] = useState(initial.models);
  const [model, setModel] = useState<DiagnosticModel>("openai/gpt-6-astra");
  const [output, setOutput] = useState("");
  const [answer, setAnswer] = useState("");
  const [answerModel, setAnswerModel] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState(initial.availabilityError);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const analyze = useServerFn(analyzeTestnetProbe);
  const loadModels = useServerFn(getDiagnosticModels);
  async function refreshModels() {
    setRefreshing(true); setError("");
    try { setModels(await loadModels()); }
    catch { setError("Available AI models could not be loaded. Your input and selected model have been kept."); }
    finally { setRefreshing(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = diagnosticInputSchema.safeParse({ model, output });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the pasted output."); return; }
    setBusy(true); setError(""); setAnswer(""); setReference("");
    setAnswerModel(models.find(choice => choice.id === model)?.name ?? model);
    let terminal = false;
    try {
      const response = await analyze({ data: parsed.data });
      if (!response.ok || !response.body) throw new Error("Analysis unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const consume = (line: string) => {
        if (!line.trim()) return;
        const item = diagnosticEventSchema.parse(JSON.parse(line));
        if (item.type === "text") setAnswer(previous => previous + item.text);
        else {
          terminal = true; setReference(item.reference);
          if (item.type === "error") setError(item.message);
        }
      };
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) consume(line);
      }
      buffer += decoder.decode(); consume(buffer);
      if (!terminal) throw new Error("Interrupted analysis");
    } catch {
      setError("The analysis connection ended unexpectedly. Your input and any partial answer are kept. The request may have been billed; check its status before trying again.");
    } finally { setBusy(false); }
  }
  const selectedAvailable = models.some(choice => choice.id === model);
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:px-6 md:py-16">
      <Button asChild variant="ghost" size="sm"><Link to="/escrow"><ArrowLeft /> Testnet escrow</Link></Button>
      <p className="mt-8 font-mono text-xs uppercase text-primary">TRS / Server operations</p>
      <h1 className="mt-3 flex items-center gap-3 font-display text-3xl font-semibold"><Activity className="h-7 w-7 shrink-0 text-primary" />Node diagnostics</h1>
      <p className="mt-4 border-l-2 border-primary pl-4 text-sm leading-6 text-muted-foreground">Testnet only · Administrator access · No wallet or server changes</p>
      <form onSubmit={submit} className="mt-8 border-y border-border py-7">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64"><label htmlFor="diagnostic-model" className="text-sm">AI model</label>
            <Select value={model} onValueChange={value => { const found = models.find(choice => choice.id === value); if (found) setModel(found.id); }} disabled={busy || refreshing || models.length === 0}>
              <SelectTrigger id="diagnostic-model" className="mt-2 h-11"><SelectValue placeholder="Choose model" /></SelectTrigger>
              <SelectContent>{models.map(choice => <SelectItem key={choice.id} value={choice.id}>{choice.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button type="button" size="icon" variant="outline" className="h-11 w-11" aria-label="Refresh available models" title="Refresh available models" disabled={busy || refreshing} onClick={refreshModels}><RefreshCw className={refreshing ? "animate-spin motion-reduce:animate-none" : ""} /></Button>
        </div>
        {!selectedAvailable && <p className="mt-3 text-sm text-muted-foreground">The selected model is unavailable. Choose an available model; no automatic substitution is made.</p>}
        <label htmlFor="probe-output" className="mt-6 block text-sm">Testnet node probe output</label>
        <Textarea id="probe-output" value={output} onChange={event => setOutput(event.target.value)} disabled={busy} maxLength={16000} required spellCheck={false} className="mt-2 min-h-64 resize-y font-mono text-xs leading-6" />
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>No passwords, wallet keys, or recovery phrases.</span><span>{output.length.toLocaleString()} / 16,000</span></div>
        <p className="mt-4 text-xs leading-5 text-muted-foreground">Submitting sends this output to the selected AI provider through Lovable AI and uses workspace AI credits. TRS does not save the pasted output. AI explanations can be wrong; verify before taking action.</p>
        <Button type="submit" className="mt-5" disabled={busy || refreshing || !selectedAvailable || !output.trim()}><Sparkles />{busy ? "Analyzing…" : "Analyze status"}</Button>
      </form>
      {error && <p role="alert" className="mt-5 break-words text-sm text-destructive">{error}</p>}
      {(busy || answer) && <section className="py-8" aria-busy={busy}>
        <div className="flex flex-wrap justify-between gap-2"><h2 className="font-display text-xl">Status explanation</h2><span className="text-xs text-muted-foreground">{answerModel}</span></div>
        {busy && <p role="status" className="mt-3 text-sm text-primary">{answer ? "Receiving explanation…" : "Reviewing the pasted snapshot…"}</p>}
        <div data-testid="diagnostic-answer" className="mt-5 whitespace-pre-wrap break-words text-sm leading-7">{answer}</div>
      </section>}
      {reference && <p className="mt-3 break-all font-mono text-xs text-muted-foreground">Request reference: {reference}</p>}
    </main>
  </AccountFrame>;
}
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PencilLine, RotateCcw, Settings2 } from "lucide-react";
import { memberTextOptions } from "@/lib/member-access-queries";
import { memberContentPath } from "@/lib/membership-tiers";
import { deleteMemberTextOverride, saveMemberTextOverride } from "@/lib/member-content.functions";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";

export type TextSelection = { id?: string; routePath: string; sourceText: string; replacementText: string };

function editableTextNode(element: Element | null) {
  if (!element || element.closest("[data-member-text-editor]") || element.closest("script,style,textarea,input")) return null;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.textContent?.trim() && !node.parentElement?.closest("script,style,textarea,input,[data-member-text-editor]") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  return walker.nextNode() as Text | null;
}

export function MemberTextEditDialog({ selection, onClose }: { selection: TextSelection; onClose: () => void }) {
  const [replacement, setReplacement] = useState(selection.replacementText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = useServerFn(saveMemberTextOverride);
  const restore = useServerFn(deleteMemberTextOverride);
  const client = useQueryClient();

  async function invalidate() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["member-text", selection.routePath] }),
      client.invalidateQueries({ queryKey: ["member-text", "all"] }),
    ]);
  }
  async function submit() {
    if (!replacement.trim()) { setError("Enter replacement text, or restore the original instead."); return; }
    setBusy(true); setError("");
    try {
      const result = await save({ data: { routePath: selection.routePath, sourceText: selection.sourceText, replacementText: replacement } });
      if (!result.success) { setError(result.message); return; }
      await invalidate(); onClose();
    } catch { setError("Page text could not be saved."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!selection.id) return;
    setBusy(true); setError("");
    try {
      const result = await restore({ data: { id: selection.id } });
      if (!result.success) { setError(result.message); return; }
      await invalidate(); onClose();
    } catch { setError("Original text could not be restored."); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent data-member-text-editor className="max-w-2xl">
      <DialogHeader><DialogTitle>Edit page text</DialogTitle><DialogDescription>{selection.routePath} · Every matching occurrence of this static text on the page changes.</DialogDescription></DialogHeader>
      <div className="min-w-0"><p className="font-mono text-xs uppercase text-muted-foreground">Original</p><p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-border pl-3 text-sm">{selection.sourceText}</p></div>
      <label className="text-sm">Replacement<Textarea className="mt-2 min-h-32" value={replacement} maxLength={10_000} autoFocus onChange={(event) => setReplacement(event.target.value)} /></label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter className="gap-2 sm:justify-between">
        {selection.id ? <Button type="button" variant="outline" disabled={busy} onClick={() => void remove()}><RotateCcw />Restore original</Button> : <span />}
        <Button type="button" disabled={busy || replacement.trim() === selection.sourceText} onClick={() => void submit()}>{busy ? "Saving…" : "Save text"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function MemberTextManager() {
  const { pathname } = useLocation();
  const routePath = memberContentPath(pathname);
  const { data: rows = [] } = useQuery(memberTextOptions(routePath));
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const originals = useRef(new WeakMap<Text, string>());
  const overriddenNodes = useRef(new Set<Text>());

  useEffect(() => {
    const bySource = new Map(rows.map((row) => [row.source_text, row.replacement_text]));
    const apply = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => node.parentElement?.closest("script,style,textarea,input,[data-member-text-editor]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      for (const node of nodes) {
        const current = node.nodeValue ?? "";
        const savedOriginal = originals.current.get(node);
        const basis = savedOriginal ?? current;
        const source = basis.trim();
        const replacement = bySource.get(source);
        if (replacement !== undefined) {
          if (savedOriginal === undefined) originals.current.set(node, current);
          overriddenNodes.current.add(node);
          const next = basis.replace(source, replacement);
          if (current !== next) node.nodeValue = next;
        } else if (savedOriginal !== undefined) {
          originals.current.delete(node);
          overriddenNodes.current.delete(node);
          if (current !== savedOriginal) node.nodeValue = savedOriginal;
        }
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      for (const node of overriddenNodes.current) {
        const original = originals.current.get(node);
        if (original !== undefined && node.isConnected) node.nodeValue = original;
      }
      overriddenNodes.current.clear();
      originals.current = new WeakMap<Text, string>();
    };
  }, [rows, routePath]);

  useEffect(() => {
    document.body.classList.toggle("member-text-editing", editing);
    if (!editing) return () => document.body.classList.remove("member-text-editing");
    const listener = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest("[data-member-text-editor]")) return;
      let element: Element | null = target;
      let text: Text | null = null;
      while (element) {
        text = editableTextNode(element);
        if (text) break;
        element = element.parentElement;
      }
      if (!text) return;
      event.preventDefault(); event.stopPropagation();
      const original = originals.current.get(text) ?? text.nodeValue ?? "";
      const source = original.trim();
      if (!source) return;
      const existing = rows.find((row) => row.source_text === source);
      setSelection({ ...(existing?.id ? { id: existing.id } : {}), routePath, sourceText: existing?.source_text ?? source, replacementText: existing?.replacement_text ?? source });
    };
    document.addEventListener("click", listener, true);
    return () => { document.body.classList.remove("member-text-editing"); document.removeEventListener("click", listener, true); };
  }, [editing, rows, routePath]);

  return <div data-member-text-editor className="fixed bottom-20 right-3 z-50 flex flex-col items-end gap-2 md:bottom-5 md:right-5">
    {editing ? <Link to="/admin/content" className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-lg"><Settings2 className="mr-1 inline h-3.5 w-3.5" />Saved text</Link> : null}
    <Button type="button" variant={editing ? "default" : "outline"} className="shadow-lg" onClick={() => setEditing((value) => !value)}><PencilLine />{editing ? "Done editing" : "Edit page text"}</Button>
    {editing ? <p className="max-w-64 rounded-md border border-border bg-card px-3 py-2 text-right text-xs text-muted-foreground shadow-lg">Click any static wording on this page. Links and controls will not activate while editing.</p> : null}
    {selection ? <MemberTextEditDialog selection={selection} onClose={() => setSelection(null)} /> : null}
  </div>;
}

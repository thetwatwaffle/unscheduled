import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, MapPin, PencilLine, RotateCcw, Settings2, Trash2, X } from "lucide-react";
import { memberTextOptions, sitePageMarksOptions, type SitePageMark } from "@/lib/member-access-queries";
import { memberContentPath } from "@/lib/membership-tiers";
import { deleteMemberTextOverride, deleteSitePageMark, saveMemberTextOverride, saveSitePageMark } from "@/lib/member-content.functions";
import { myAccountOptions } from "@/lib/account-queries";
import { useAccountSession } from "@/components/account-session";
import { clampUnit, elementSelector, isPublicContentPath, markAnchorText } from "@/lib/site-content";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";

export type TextSelection = { id?: string; routePath: string; sourceText: string; replacementText: string };
type TextDraft = { id?: string; replacementText: string | null };
type PageMark = Omit<SitePageMark, "id"> & { key: string; id?: string };
type MarkDraft = { mark: PageMark; deleted: boolean };

const emptyTextRows: Array<{
  id: string;
  route_path: string;
  source_hash: string;
  source_text: string;
  replacement_text: string;
  updated_at: string;
}> = [];
const emptyMarks: SitePageMark[] = [];

function editableTextNode(element: Element | null) {
  if (!element || element.closest("[data-member-text-editor]") || element.closest("script,style,textarea,input")) return null;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.textContent?.trim() && !node.parentElement?.closest("script,style,textarea,input,[data-member-text-editor]") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  return walker.nextNode() as Text | null;
}

export function MemberTextEditDialog({ selection, onClose, onStage }: {
  selection: TextSelection;
  onClose: () => void;
  onStage?: (replacement: string | null) => void;
}) {
  const [replacement, setReplacement] = useState(selection.replacementText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = useServerFn(saveMemberTextOverride);
  const restore = useServerFn(deleteMemberTextOverride);
  const client = useQueryClient();

  async function invalidate() {
    await client.invalidateQueries({ queryKey: ["member-text"] });
  }
  async function submit() {
    if (!replacement.trim()) { setError("Enter replacement text, or restore the original instead."); return; }
    if (onStage) { onStage(replacement); onClose(); return; }
    setBusy(true); setError("");
    try {
      const result = await save({ data: { routePath: selection.routePath, sourceText: selection.sourceText, replacementText: replacement } });
      if (!result.success) { setError(result.message); return; }
      await invalidate(); onClose();
    } catch { setError("Page text could not be saved."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (onStage) { onStage(null); onClose(); return; }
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
        {selection.id || selection.replacementText !== selection.sourceText ? <Button type="button" variant="outline" disabled={busy} onClick={() => void remove()}><RotateCcw />Restore original</Button> : <span />}
        <Button type="button" disabled={busy || replacement.trim() === selection.sourceText} onClick={() => void submit()}>{busy ? "Saving…" : onStage ? "Stage change" : "Save text"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function PageMarkDialog({ mark, onClose, onStage }: {
  mark: PageMark;
  onClose: () => void;
  onStage: (mark: PageMark, note: string, remove: boolean) => void;
}) {
  const [note, setNote] = useState(mark.note);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent data-member-text-editor className="max-w-xl">
      <DialogHeader><DialogTitle>{mark.id ? "Page placement mark" : "Mark this spot"}</DialogTitle><DialogDescription>Only Admin, TRS and TheTwatWaffler can see this mark. Use the note to say what should be added here later.</DialogDescription></DialogHeader>
      <div className="min-w-0 border-y border-border py-4">
        <p className="font-mono text-xs text-primary">{mark.routePath}</p>
        <p className="mt-2 break-words text-sm">{mark.anchorText}</p>
        <p className="mt-2 break-all font-mono text-[11px] leading-5 text-muted-foreground">{mark.selector}</p>
      </div>
      <label className="text-sm">Private note <span className="text-muted-foreground">(optional)</span><Textarea className="mt-2 min-h-28" value={note} maxLength={1_000} placeholder="Example: Add the new banner image at this exact spot." onChange={(event) => setNote(event.target.value)} /></label>
      <DialogFooter className="gap-2 sm:justify-between">
        <Button type="button" variant="outline" onClick={() => { onStage(mark, note, true); onClose(); }}><Trash2 />{mark.id ? "Remove mark" : "Cancel mark"}</Button>
        <Button type="button" onClick={() => { onStage(mark, note, false); onClose(); }}><MapPin />Stage mark</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function PageMarkButton({ mark, positionVersion, onSelect }: { mark: PageMark; positionVersion: number; onSelect: () => void }) {
  void positionVersion;
  let element: Element | null = null;
  try { element = document.querySelector(mark.selector); } catch { return null; }
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  const left = rect.left + rect.width * mark.offsetX;
  const top = rect.top + rect.height * mark.offsetY;
  return <button
    type="button"
    aria-label={`Page mark: ${mark.note || mark.anchorText}`}
    title={mark.note || mark.anchorText}
    className="fixed z-[60] flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-lg"
    style={{ left, top }}
    onClick={(event) => { event.preventDefault(); event.stopPropagation(); onSelect(); }}
  ><MapPin className="size-4" aria-hidden /></button>;
}

export function MemberTextManager() {
  const user = useAccountSession();
  const { pathname } = useLocation();
  const routePath = memberContentPath(pathname);
  const [mounted, setMounted] = useState(false);
  const account = useQuery({ ...myAccountOptions, enabled: mounted && Boolean(user) });
  const canEdit = Boolean(account.data?.canEditContent);
  const textQuery = useQuery({ ...memberTextOptions(routePath), enabled: mounted && (Boolean(user) || isPublicContentPath(routePath)) });
  const rows = textQuery.data ?? emptyTextRows;
  const marksQuery = useQuery({ ...sitePageMarksOptions(routePath), enabled: mounted && canEdit });
  const savedMarks = marksQuery.data ?? emptyMarks;
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"text" | "mark">("text");
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [markSelection, setMarkSelection] = useState<PageMark | null>(null);
  const [textDrafts, setTextDrafts] = useState<Record<string, TextDraft>>({});
  const [markDrafts, setMarkDrafts] = useState<Record<string, MarkDraft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [positionVersion, setPositionVersion] = useState(0);
  const originals = useRef(new WeakMap<Text, string>());
  const overriddenNodes = useRef(new Set<Text>());
  const saveText = useServerFn(saveMemberTextOverride);
  const restoreText = useServerFn(deleteMemberTextOverride);
  const saveMark = useServerFn(saveSitePageMark);
  const removeMark = useServerFn(deleteSitePageMark);
  const client = useQueryClient();

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    setEditing(false); setSelection(null); setMarkSelection(null); setTextDrafts({}); setMarkDrafts({}); setError("");
  }, [routePath]);

  const effectiveText = useMemo(() => {
    const result = new Map(rows.map((row) => [row.source_text, row.replacement_text]));
    for (const [sourceText, draft] of Object.entries(textDrafts)) {
      if (draft.replacementText === null) result.delete(sourceText);
      else result.set(sourceText, draft.replacementText);
    }
    return result;
  }, [rows, textDrafts]);

  const effectiveMarks = useMemo(() => {
    const drafts = Object.values(markDrafts);
    const base = savedMarks.filter((mark) => !drafts.some((draft) => draft.mark.id === mark.id));
    const changed = drafts.filter((draft) => !draft.deleted).map((draft) => draft.mark);
    return [...base.map((mark) => ({ ...mark, key: mark.id })), ...changed];
  }, [savedMarks, markDrafts]);

  useEffect(() => {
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
        const replacement = effectiveText.get(source);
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
  }, [effectiveText, routePath]);

  useEffect(() => {
    document.body.classList.toggle("member-text-editing", editing && mode === "text");
    document.body.classList.toggle("member-mark-editing", editing && mode === "mark");
    if (!editing) return () => document.body.classList.remove("member-text-editing", "member-mark-editing");
    const listener = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest("[data-member-text-editor]")) return;
      event.preventDefault(); event.stopPropagation();
      if (mode === "mark") {
        const rect = target.getBoundingClientRect();
        const offsetX = clampUnit((event.clientX - rect.left) / Math.max(1, rect.width));
        const offsetY = clampUnit((event.clientY - rect.top) / Math.max(1, rect.height));
        const key = `new:${crypto.randomUUID()}`;
        setMarkSelection({
          key, routePath, selector: elementSelector(target), anchorText: markAnchorText(target), note: "",
          offsetX, offsetY, pageX: Math.max(0, Math.round(window.scrollX + event.clientX)), pageY: Math.max(0, Math.round(window.scrollY + event.clientY)),
        });
        return;
      }
      let element: Element | null = target;
      let text: Text | null = null;
      while (element) {
        text = editableTextNode(element);
        if (text) break;
        element = element.parentElement;
      }
      if (!text) return;
      const original = originals.current.get(text) ?? text.nodeValue ?? "";
      const source = original.trim();
      if (!source) return;
      const existing = rows.find((row) => row.source_text === source);
      setSelection({ ...(existing?.id ? { id: existing.id } : {}), routePath, sourceText: existing?.source_text ?? source, replacementText: effectiveText.get(source) ?? source });
    };
    document.addEventListener("click", listener, true);
    return () => { document.body.classList.remove("member-text-editing", "member-mark-editing"); document.removeEventListener("click", listener, true); };
  }, [editing, mode, rows, effectiveText, routePath]);

  useEffect(() => {
    if (!canEdit || !effectiveMarks.length) return;
    const update = () => setPositionVersion((version) => version + 1);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [canEdit, effectiveMarks.length]);

  const hasChanges = Object.keys(textDrafts).length + Object.keys(markDrafts).length > 0;

  function stageText(replacement: string | null) {
    if (!selection) return;
    const existing = rows.find((row) => row.source_text === selection.sourceText);
    setTextDrafts((current) => {
      const next = { ...current };
      const unchanged = replacement !== null && (existing ? replacement === existing.replacement_text : replacement === selection.sourceText);
      if (unchanged || (replacement === null && !existing)) delete next[selection.sourceText];
      else next[selection.sourceText] = { ...(existing?.id ? { id: existing.id } : {}), replacementText: replacement };
      return next;
    });
    setError("");
  }

  function stageMark(mark: PageMark, note: string, deleted: boolean) {
    const changed = { ...mark, note };
    setMarkDrafts((current) => {
      const next = { ...current };
      if (deleted && !mark.id) delete next[mark.key];
      else if (!deleted && mark.id && savedMarks.find((saved) => saved.id === mark.id)?.note === note) delete next[mark.key];
      else next[mark.key] = { mark: changed, deleted };
      return next;
    });
    setError("");
  }

  function discard() {
    setTextDrafts({}); setMarkDrafts({}); setSelection(null); setMarkSelection(null); setError("");
  }

  async function saveChanges() {
    setBusy(true); setError("");
    try {
      for (const [sourceText, draft] of Object.entries(textDrafts)) {
        if (draft.replacementText === null) {
          if (draft.id) {
            const result = await restoreText({ data: { id: draft.id } });
            if (!result.success) { setError(result.message); return; }
          }
        } else {
          const result = await saveText({ data: { routePath, sourceText, replacementText: draft.replacementText } });
          if (!result.success) { setError(result.message); return; }
        }
      }
      for (const draft of Object.values(markDrafts)) {
        if (draft.deleted) {
          if (draft.mark.id) {
            const result = await removeMark({ data: { id: draft.mark.id } });
            if (!result.success) { setError(result.message); return; }
          }
        } else {
          const mark = draft.mark;
          const result = await saveMark({ data: {
            ...(mark.id ? { id: mark.id } : {}), routePath: mark.routePath, selector: mark.selector, anchorText: mark.anchorText,
            note: mark.note, offsetX: mark.offsetX, offsetY: mark.offsetY, pageX: mark.pageX, pageY: mark.pageY,
          } });
          if (!result.success) { setError(result.message); return; }
        }
      }
      await Promise.all([
        client.refetchQueries({ queryKey: ["member-text", routePath] }),
        client.refetchQueries({ queryKey: ["site-page-marks", routePath] }),
      ]);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["member-text", "all"] }),
        client.invalidateQueries({ queryKey: ["site-page-marks", "all"] }),
      ]);
      discard();
    } catch { setError("Changes could not be saved. Your drafts are still here; please try again."); }
    finally { setBusy(false); }
  }

  if (!mounted) return null;
  return <div data-member-text-editor>
    {canEdit ? effectiveMarks.map((mark) => <PageMarkButton key={mark.key} mark={mark} positionVersion={positionVersion} onSelect={() => { setEditing(true); setMode("mark"); setMarkSelection(mark); }} />) : null}
    {canEdit ? <div className={`fixed right-3 z-[70] flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2 md:right-5 ${user ? "bottom-24 md:bottom-5" : "bottom-4"}`}>
      {editing ? <Link to="/admin/content" className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-lg"><Settings2 className="mr-1 inline h-3.5 w-3.5" />Saved content & marks</Link> : null}
      {editing ? <div className="flex flex-wrap justify-end gap-2 rounded-md border border-border bg-card p-2 shadow-lg">
        <Button type="button" size="sm" variant={mode === "text" ? "default" : "outline"} onClick={() => setMode("text")}><PencilLine />Edit text</Button>
        <Button type="button" size="sm" variant={mode === "mark" ? "default" : "outline"} onClick={() => setMode("mark")}><MapPin />Mark a spot</Button>
      </div> : null}
      {editing ? <div className="flex flex-wrap justify-end gap-2 rounded-md border border-border bg-card p-2 shadow-lg">
        <Button type="button" size="sm" disabled={busy || !hasChanges} onClick={() => void saveChanges()}><Check />{busy ? "Saving…" : "Save"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || !hasChanges} onClick={discard}><X />Discard</Button>
      </div> : null}
      <Button type="button" variant={editing ? "default" : "outline"} className="shadow-lg" onClick={() => {
        if (editing && hasChanges) { setError("Save or discard your pending changes before closing the editor."); return; }
        setEditing((value) => !value); setError("");
      }}><PencilLine />{editing ? "Close editor" : "Edit website"}</Button>
      {editing ? <p className="max-w-72 rounded-md border border-border bg-card px-3 py-2 text-right text-xs text-muted-foreground shadow-lg">{mode === "text" ? "Click any static wording. Links and controls will not activate while editing." : "Click the exact spot for a future picture, text box, icon or other addition."}</p> : null}
      {error ? <p role="alert" className="max-w-72 rounded-md border border-destructive bg-card px-3 py-2 text-right text-xs text-destructive shadow-lg">{error}</p> : null}
    </div> : null}
    {selection ? <MemberTextEditDialog selection={selection} onClose={() => setSelection(null)} onStage={stageText} /> : null}
    {markSelection ? <PageMarkDialog key={markSelection.key} mark={markSelection} onClose={() => setMarkSelection(null)} onStage={stageMark} /> : null}
  </div>;
}

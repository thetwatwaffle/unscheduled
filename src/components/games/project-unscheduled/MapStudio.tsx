import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { ASSET_ROOT } from "@/games/project-unscheduled/config";
import { Cell } from "@/games/project-unscheduled/dungeon/generator";
import { THEMES, THEME_IDS, type TilesetData } from "@/games/project-unscheduled/themes";
import { parseTilesetPack, PACK_LIMIT, type TilesetPack } from "@/games/project-unscheduled/editor/tilesetPack";
import { loadDraft, saveDraft, loadTilesetPack, saveTilesetPack } from "@/games/project-unscheduled/editor/drafts";
import {
  commit, draftWarning, fillRegion, MAX_SIZE, MIN_SIZE, newDraft, paintLine, parseDraft, redo,
  resizeDraft, startHistory, undo, type History, type PaintCell, type Point, type RoomDraft, type EditorThemeId,
} from "@/games/project-unscheduled/editor/roomDraft";
import type { EditorViewport } from "@/games/project-unscheduled/editor/preview";
import { loadPrivateGameFiles } from "../private-game-files";

type Tool = "brush" | "fill" | "erase" | "pan";
type Stroke = { start: Point; last: Point; screen: Point; draft: RoomDraft; moved: boolean };
const control = "min-h-11 rounded-md border border-slate-600 px-3 py-1 text-sm font-medium text-slate-100 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400";
const active = "border-cyan-400 bg-cyan-900";
const inactive = "bg-slate-800";
const pos = (e: ReactPointer<HTMLDivElement>): Point => {
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
};
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function MapStudio({ accountId, exit, openPrototype }: { accountId: string; exit(): void; openPrototype(): void }) {
  const [history, setHistory] = useState<History>(() => startHistory(newDraft()));
  const historyRef = useRef(history);
  const draft = history.current;
  const host = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const view = useRef<EditorViewport | null>(null);
  const [pack, setPack] = useState<TilesetPack | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [importError, setImportError] = useState("");
  const [status, setStatus] = useState("Loading local draft…");
  const [tool, setTool] = useState<Tool>("brush");
  const [material, setMaterial] = useState<PaintCell>(Cell.Floor);
  const [grid, setGrid] = useState(true);
  const [collision, setCollision] = useState(false);
  const settings = useRef({ grid, collision });
  settings.current = { grid, collision };
  const [width, setWidth] = useState(String(draft.width));
  const [height, setHeight] = useState(String(draft.height));
  const [name, setName] = useState(draft.name);
  const [atlas, setAtlas] = useState<{ image: string; data: TilesetData; size: [number, number] } | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const revision = useRef(0);
  const pointers = useRef(new Map<number, Point>());
  const multi = useRef(false);
  const stroke = useRef<Stroke | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDraft(accountId), loadTilesetPack(accountId).catch(() => null)]).then(([saved, localPack]) => {
      if (cancelled) return;
      setPack(localPack);
      if (saved) {
        const next = startHistory(saved);
        historyRef.current = next; setHistory(next);
      }
      setStatus(saved ? "Local draft restored" : "New room · not saved yet");
    }).catch(() => {
      if (!cancelled) setStatus("Local draft could not be read. Import a backup or make a new draft.");
    }).finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [accountId]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => {
    setWidth(String(draft.width)); setHeight(String(draft.height)); setName(draft.name);
  }, [draft.width, draft.height, draft.name]);

  const scheduleSave = (snapshot: RoomDraft) => {
    const id = ++revision.current;
    setStatus("Saving locally…");
    writes.current = writes.current.catch(() => undefined).then(() => saveDraft(accountId, snapshot))
      .then(() => { if (id === revision.current) setStatus("Saved on this device"); })
      .catch(() => { if (id === revision.current) setStatus("Local save failed. Export a JSON backup."); });
  };
  const show = (snapshot: RoomDraft) => view.current?.draw(snapshot, settings.current.grid, settings.current.collision);
  const replaceHistory = (next: History) => {
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next); show(next.current); scheduleSave(next.current);
  };
  const edit = (snapshot: RoomDraft) => replaceHistory(commit(historyRef.current, snapshot));

  useEffect(() => {
    if (!loaded || !host.current) return;
    let cancelled = false, destroy: (() => void) | undefined;
    setReady(false); setError(""); setAtlas(null); view.current = null;
    const fail = (message: string) => { if (!cancelled) { setError(message); setReady(false); } };
    const resolveAtlas = async () => {
      if (draft.theme === "industrial") {
        if (!pack) throw new Error("Import the Industrial tileset JSON to preview this room.");
        return { imageUrl: "data:image/png;base64," + pack.imagePngBase64, data: pack.tileset, size: {w:pack.width,h:pack.height} };
      }
      const theme = THEMES[draft.theme];
      const image = theme.image.slice(ASSET_ROOT.length + 1), json = theme.json.slice(ASSET_ROOT.length + 1);
      const urls = await loadPrivateGameFiles("project-unscheduled/", [image, json]);
      const imageUrl = urls.get(image), jsonUrl = urls.get(json);
      if (!imageUrl || !jsonUrl) throw new Error("The theme atlas is unavailable to this session.");
      const response = await fetch(jsonUrl);
      if (!response.ok) throw new Error("The theme metadata could not load.");
      const raw = await response.json() as { tileset?: TilesetData; meta?: { size?: { w: number; h: number } } };
      const size = raw.meta?.size;
      if (!raw.tileset || !size || !Number.isFinite(size.w) || !Number.isFinite(size.h) || size.w < 64 || size.h < 64)
        throw new Error("The theme metadata is invalid.");
      return { imageUrl, data:raw.tileset, size };
    };
    Promise.all([import("@/games/project-unscheduled/createGame"), resolveAtlas()])
      .then(([{ createEditorGame }, { imageUrl, data, size }]) => {
        if (cancelled || !host.current) return;
        setAtlas({ image: imageUrl, data, size: [size.w, size.h] });
        const game = createEditorGame(host.current, {
          draft: historyRef.current.current, tileset: data, imageUrl,
          ready: (next) => {
            if (cancelled) return;
            view.current = next; show(historyRef.current.current); setReady(true);
          },
          failed: fail,
        });
        destroy = () => game.destroy(true);
      }).catch(cause => fail(cause instanceof Error ? cause.message : "The map preview could not load."));
    return () => { cancelled = true; view.current = null; destroy?.(); };
  }, [loaded, draft.theme, pack]);

  useEffect(() => {
    view.current?.draw(historyRef.current.current, grid, collision);
  }, [grid, collision]);

  const value = tool === "erase" ? Cell.Wall : material;
  const down = (e: ReactPointer<HTMLDivElement>) => {
    if (!ready || !view.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    const at = pos(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size > 1) {
      // Roll back the entire uncommitted stroke if a second finger starts a gesture.
      multi.current = true; stroke.current = null; show(historyRef.current.current); return;
    }
    if (tool !== "pan") {
      const p = view.current.cellAt(at.x, at.y);
      const current = historyRef.current.current;
      p.x = Math.max(-1, Math.min(current.width, p.x));
      p.y = Math.max(-1, Math.min(current.height, p.y));
      stroke.current = { start: p, last: p, screen: at, draft: historyRef.current.current, moved: false };
    }
  };
  const move = (e: ReactPointer<HTMLDivElement>) => {
    const v = view.current, prior = pointers.current.get(e.pointerId);
    if (!v || !prior) return;
    const at = pos(e), old = Array.from(pointers.current.values());
    pointers.current.set(e.pointerId, at);
    const next = Array.from(pointers.current.values());
    if (multi.current) {
      if (old.length === 2 && next.length === 2) {
        const a = midpoint(old[0]!, old[1]!), b = midpoint(next[0]!, next[1]!);
        const span = distance(old[0]!, old[1]!);
        v.pan(b.x - a.x, b.y - a.y);
        if (span > 4) v.zoomBy(distance(next[0]!, next[1]!) / span, b.x, b.y);
      }
      return;
    }
    if (tool === "pan") { v.pan(at.x - prior.x, at.y - prior.y); return; }
    const s = stroke.current;
    if (!s || tool === "fill") return;
    if (!s.moved && distance(at, s.screen) < 4) return;
    s.moved = true;
    const p = v.cellAt(at.x, at.y);
    // Clamp pointer coordinates outside a zoomed room before interpolating.
    p.x = Math.max(-1, Math.min(s.draft.width, p.x));
    p.y = Math.max(-1, Math.min(s.draft.height, p.y));
    s.draft = paintLine(s.draft, s.last, p, value); s.last = p;
    show(s.draft);
  };
  const finish = (e: ReactPointer<HTMLDivElement>, cancelled = false) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (multi.current) {
      if (!pointers.current.size) multi.current = false;
      return;
    }
    const s = stroke.current; stroke.current = null;
    if (!s) return;
    if (cancelled) { show(historyRef.current.current); return; }
    if (tool === "fill") edit(fillRegion(s.draft, s.start, value));
    else edit(s.moved ? s.draft : paintLine(s.draft, s.start, s.start, value));
  };

  const exportRoom = () => {
    const blob = new Blob([JSON.stringify(historyRef.current.current, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = (draft.name.replace(/[^a-zA-Z0-9_-]+/g, "-") || "room") + ".json";
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importRoom = async (file?: File) => {
    if (!file) return;
    setImportError("");
    setStatus("Importing…");
    try {
      if (file.size > PACK_LIMIT) throw new Error("Import file is too large.");
      const raw = JSON.parse(await file.text());
      if (raw?.format === "unscheduled-tileset") {
        const next = parseTilesetPack(raw);
        // Decode before saving so malformed PNGs cannot replace a valid local atlas.
        const image = new Image();
        image.src = "data:image/png;base64," + next.imagePngBase64;
        await image.decode();
        if (image.naturalWidth !== next.width || image.naturalHeight !== next.height) throw new Error("Invalid tileset image.");
        await saveTilesetPack(accountId, next);
        setPack(next);
        edit({ ...historyRef.current.current, theme: "industrial" });
      } else {
        if (file.size > 128 * 1024) throw new Error("Room file is too large.");
        edit(parseDraft(raw));
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not import JSON.";
      setImportError(message); setStatus(message);
    }
    finally { if (input.current) input.current.value = ""; }
  };
  const applySize = () => {
    try { edit(resizeDraft(historyRef.current.current, Number(width), Number(height))); }
    catch (cause) { setStatus(cause instanceof Error ? cause.message : "Invalid size."); }
  };
  const warning = draftWarning(draft);
  const swatch = (label: string, tileName: string, paint: PaintCell) => {
    const index = atlas?.data.tiles[tileName]?.gridIndex;
    const cols = atlas ? atlas.size[0] / 64 : 1;
    return <button type="button" aria-pressed={material === paint} className={control + " flex items-center gap-2 " + (material === paint ? active : inactive)}
      disabled={!ready} onClick={() => { setMaterial(paint); setTool("brush"); }}>
      <span aria-hidden className="block size-8 rounded-sm border border-slate-600" style={atlas && index !== undefined ? {
        imageRendering: draft.theme === "industrial" ? "pixelated" : "auto", backgroundImage: "url(" + atlas.image + ")", backgroundSize: (atlas.size[0] / 2) + "px " + (atlas.size[1] / 2) + "px",
        backgroundPosition: -(index % cols) * 32 + "px " + -Math.floor(index / cols) * 32 + "px",
      } : { backgroundColor: paint === Cell.Floor ? "#414b51" : "#77848c" }} />{label}
    </button>;
  };

  return <main className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100" style={{ height: "100dvh", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", overscrollBehavior: "none" }}>
    <header className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-3 py-2">
      <button className={control + " " + inactive} onClick={exit}>← Game</button>
      <h1 className="mr-auto text-base font-bold">Map Studio</h1>
      <button className={control + " " + active} disabled={!loaded || !pack} title={!pack ? "Import the Industrial tileset first" : "Open the fixed interaction room"} onClick={openPrototype}>2.5D Lab</button>
      <button className={control + " " + inactive} disabled={!loaded} onClick={() => scheduleSave(draft)}>Save</button>
      <button className={control + " " + inactive} disabled={!loaded} onClick={exportRoom}>Export</button>
      <button className={control + " " + inactive} disabled={!loaded} onClick={() => input.current?.click()}>Import</button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={e => void importRoom(e.target.files?.[0])} />
    </header>
    {importError && <div role="alert" className="flex shrink-0 items-center justify-between gap-2 bg-red-950 px-3 py-2 text-sm text-red-100">{importError}<button className={control} onClick={() => setImportError("")}>Dismiss</button></div>}
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <section className="relative min-h-0 min-w-0 flex-1 bg-slate-900">
        <div ref={host} className="absolute inset-0 overflow-hidden" aria-hidden="true"/>
        <div aria-label="Room painting canvas" className="absolute inset-0 select-none" style={{ touchAction: "none" }}
          onPointerDown={down} onPointerMove={move} onPointerUp={e => finish(e)} onPointerCancel={e => finish(e, true)}
          onLostPointerCapture={e => finish(e, true)} onWheel={e => view.current?.zoomBy(e.deltaY > 0 ? 0.85 : 1.18)} />
        {!ready && <div role={error ? "alert" : "status"} className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-slate-200">{error || "Loading theme…"}</div>}
        <div className="absolute bottom-2 left-2 flex gap-1">
          <button className={control + " " + inactive} disabled={!ready} aria-label="Zoom out" onClick={() => view.current?.zoomBy(0.8)}>−</button>
          <button className={control + " " + inactive} disabled={!ready} aria-label="Zoom in" onClick={() => view.current?.zoomBy(1.25)}>+</button>
          <button className={control + " " + inactive} disabled={!ready} onClick={() => view.current?.fit()}>Fit</button>
        </div>
      </section>
      <aside className="max-h-[42dvh] shrink-0 overflow-y-auto border-t border-slate-700 bg-slate-900 p-3 md:max-h-none md:w-72 md:border-l md:border-t-0">
        <div className="flex flex-wrap gap-1.5">
          {(["brush", "erase", "fill", "pan"] as const).map(t => <button key={t} type="button" aria-pressed={tool === t}
            disabled={!ready} className={control + " capitalize " + (tool === t ? active : inactive)} onClick={() => setTool(t)}>{t}</button>)}
          <button className={control + " " + inactive} disabled={!loaded || !history.past.length} onClick={() => replaceHistory(undo(historyRef.current))}>Undo</button>
          <button className={control + " " + inactive} disabled={!loaded || !history.future.length} onClick={() => replaceHistory(redo(historyRef.current))}>Redo</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Terrain palette">
          {swatch("Floor", "floor_0", Cell.Floor)}{swatch("Wall", "wall_top_15", Cell.Wall)}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={grid} onChange={e => setGrid(e.target.checked)}/>Grid</label>
          <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={collision} onChange={e => setCollision(e.target.checked)}/>Collisions</label>
        </div>
        <div className="mt-2 grid gap-2 text-sm">
          <label>Room name<input className={control + " mt-1 w-full bg-slate-950"} value={name} maxLength={80} disabled={!loaded}
            onChange={e => setName(e.target.value)} onBlur={() => { const n = name.trim(); if (n && n !== draft.name) edit({ ...historyRef.current.current, name: n }); else setName(draft.name); }}/></label>
          <label>Theme<select className={control + " mt-1 w-full bg-slate-950"} value={draft.theme} disabled={!loaded}
            onChange={e => edit({ ...historyRef.current.current, theme: e.target.value as EditorThemeId })}>
            {THEME_IDS.map(id => <option key={id} value={id}>{THEMES[id].name}</option>)}<option value="industrial" disabled={!pack && draft.theme !== "industrial"}>Industrial (local)</option></select></label>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1">Width<input type="number" min={MIN_SIZE} max={MAX_SIZE} className={control + " mt-1 w-full bg-slate-950"} value={width} onChange={e => setWidth(e.target.value)}/></label>
            <label className="min-w-0 flex-1">Height<input type="number" min={MIN_SIZE} max={MAX_SIZE} className={control + " mt-1 w-full bg-slate-950"} value={height} onChange={e => setHeight(e.target.value)}/></label>
            <button disabled={!loaded} className={control + " " + inactive} onClick={applySize}>Resize</button>
          </div>
          <p className="text-xs text-slate-400">64px tiles · solid border · erase removes floor. Drag to paint; two fingers to pan and pinch. Import accepts room or Industrial tileset JSON.</p>
          {warning && <p role="status" className="text-xs text-amber-300">{warning}</p>}
          <p role="status" className="text-xs text-slate-300">{status}</p>
        </div>
      </aside>
    </div>
  </main>;
}

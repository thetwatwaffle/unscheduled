/**
 * Visual preview of the biome painters and pixel-art atlases.
 */
import { BIOME_ATLASES, KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "../biomeAtlas";
import { TILE } from "../config";
import { drawAtlasDungeon, drawAtlasProp } from "../dungeon/atlasDraw";
import { Cell, generateDungeon, type Dungeon, type Room, type ThemeLayout } from "../dungeon/generator";
import { canvasBrush, paintNeonShot, paintSlash } from "../dungeon/paint";
import { LEVEL_THEMES, type LevelTheme } from "../levelTheme";

function layoutFor(theme: LevelTheme): ThemeLayout {
  const kit = theme.atlas === "office" ? OFFICE_KIT : theme.atlas === "kitchen" ? KITCHEN_KIT : undefined;
  return { scatter: [], wallDecor: [], water: false, waterDecor: [], farmPlants: [], ...(kit ? { kit } : {}) };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });
}

function compactShop(): { dungeon: Dungeon; room: Room } {
  const w = 11, h = 8, pad = 2;
  const width = w + pad * 2, height = h + pad * 2;
  const cells = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (x >= pad && y >= pad && x < pad + w && y < pad + h ? Cell.Floor : Cell.Wall)));
  const room: Room = { id: 0, type: "shop", gx: 0, gy: 0, x: pad, y: pad, w, h, cx: pad + Math.floor(w / 2), cy: pad + Math.floor(h / 2), links: [] };
  const dungeon: Dungeon = { width, height, cells, rooms: [room], doors: [{ roomId: 0, x: room.cx, y: room.y + room.h, orient: "h" }, { roomId: 0, x: room.cx + 1, y: room.y + room.h, orient: "h" }], props: [], start: room, exit: room };
  return { dungeon, room };
}

function drawProps(ctx: CanvasRenderingContext2D, image: HTMLImageElement, atlas: (typeof BIOME_ATLASES)["kitchen"], dungeon: Dungeon, room: Room, shop: boolean): void {
  const props = dungeon.props.filter((p) => p.roomId === room.id).sort((a, b) => a.y - b.y || (a.layer === "ground" ? 1 : -1));
  for (const p of props) {
    const def = biomePropDef(p.name);
    let w = def?.size[0] ?? TILE, h = def?.size[1] ?? TILE;
    if (shop && p.name === "shop_counter") { w = 220; h = 120; }
    if (shop && p.name.startsWith("pedestal_")) { w = 56; h = 88; }
    if (p.layer === "ground" && !p.name.startsWith("pedestal_")) {
      const host = props.find((o) => o.layer === "object" && o.y === p.y && p.x >= o.x && p.x <= o.x + 2);
      const hostDef = host ? biomePropDef(host.name) : undefined;
      const hostW = hostDef?.size[0] ?? TILE;
      const hostLeft = (host?.x ?? p.x) * TILE;
      w = Math.max(36, w * 0.85); h = Math.max(32, h * 0.85);
      drawAtlasProp(ctx, image, atlas, p.name, hostLeft + hostW / 2 - w / 2, (host?.y ?? p.y) * TILE + 8, w, h);
    } else {
      drawAtlasProp(ctx, image, atlas, p.name, p.x * TILE + (p.name.startsWith("pedestal_") ? 8 : 0), (p.y + 1) * TILE - h, w, h);
    }
  }
}

async function roomCanvas(theme: LevelTheme, kind: "combat" | "shop"): Promise<HTMLCanvasElement> {
  const atlas = theme.atlas ? BIOME_ATLASES[theme.atlas] : undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !atlas) return canvas;
  const image = await loadImage(atlas.imageUrl);

  if (kind === "shop") {
    const { dungeon, room } = compactShop();
    const kit = theme.atlas === "office" ? OFFICE_KIT : KITCHEN_KIT;
    dungeon.props.push(
      { name: kit.shopCounter, x: room.cx - 1, y: room.y + 1, layer: "object", roomId: 0 },
      { name: kit.surface[0] ?? "mug_blue", x: room.cx, y: room.y + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_cyan", x: room.cx - 3, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_gold", x: room.cx, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_magenta", x: room.cx + 3, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: kit.corner[0] ?? "crate", x: room.x + 1, y: room.y + room.h - 1, layer: "object", roomId: 0 },
      { name: kit.corner[1] ?? kit.corner[0] ?? "crate", x: room.x + room.w - 2, y: room.y + room.h - 1, layer: "object", roomId: 0 },
    );
    const pad = 1;
    canvas.width = (room.w + pad * 2) * TILE;
    canvas.height = (room.h + pad * 2) * TILE;
    ctx.fillStyle = "#05070c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
    drawAtlasDungeon(ctx, image, atlas, dungeon, 4, new Set(dungeon.doors.map((d) => `${d.x},${d.y}`)), theme);
    drawProps(ctx, image, atlas, dungeon, room, true);
    ctx.restore();
  } else {
    const seed = theme.atlas === "office" ? 5 : 4;
    const dungeon = generateDungeon(seed, [5, 6], layoutFor(theme));
    const room = dungeon.rooms.find((r) => r.type === "combat") ?? dungeon.start;
    const pad = 1;
    canvas.width = (room.w + pad * 2) * TILE;
    canvas.height = (room.h + pad * 2) * TILE;
    ctx.fillStyle = "#05070c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
    const closed = new Set(dungeon.doors.filter((d) => d.roomId === room.id).map((d) => `${d.x},${d.y}`));
    drawAtlasDungeon(ctx, image, atlas, dungeon, seed, closed, theme);
    drawProps(ctx, image, atlas, dungeon, room, false);
    const brush = canvasBrush(ctx);
    paintNeonShot(brush, theme.fx.player, theme.fx.core, (room.cx + 1.2) * TILE, (room.cy + 0.6) * TILE, -0.35, 1.8);
    paintNeonShot(brush, theme.fx.amber, theme.fx.core, (room.cx + 2.4) * TILE, (room.cy - 0.4) * TILE, 0.15, 1.6);
    paintNeonShot(brush, theme.fx.enemy, theme.fx.core, (room.cx - 2.2) * TILE, (room.cy + 1.6) * TILE, 2.5, 1.6);
    paintSlash(brush, theme.fx.melee, theme.fx.core, room.cx * TILE, (room.cy + 1.2) * TILE, -0.2, 128);
    brush.line((room.cx - 4) * TILE, (room.cy - 1) * TILE, (room.cx + 4) * TILE, (room.cy - 3) * TILE, theme.fx.telegraph, 4, 0.95);
    ctx.restore();
  }
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(`${theme.name} · ${kind}`, 18, 28);
  return canvas;
}

export async function mountPreview(root: HTMLElement): Promise<void> {
  root.replaceChildren();
  root.style.background = "#05070c";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.gap = "16px";
  root.style.padding = "16px";
  const shots: [LevelTheme, "combat" | "shop", string][] = [
    [LEVEL_THEMES.breakfastKitchen, "combat", "combat-kitchen"],
    [LEVEL_THEMES.modernOffice, "combat", "combat-office"],
    [LEVEL_THEMES.breakfastKitchen, "shop", "shop-kitchen"],
  ];
  for (const [theme, kind, id] of shots) {
    const canvas = await roomCanvas(theme, kind);
    canvas.id = id;
    canvas.style.width = `${canvas.width}px`;
    canvas.style.maxWidth = "100%";
    canvas.style.height = "auto";
    root.append(canvas);
  }
}

declare global {
  interface Window { mountUnscheduledPreview?: typeof mountPreview }
}
window.mountUnscheduledPreview = mountPreview;

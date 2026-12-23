/**
 * Visual preview of the biome painters and pixel-art atlases.
 */
import { BIOME_ATLASES, KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "../biomeAtlas";
import { TILE } from "../config";
import { drawAtlasDungeon, drawAtlasProp } from "../dungeon/atlasDraw";
import { generateDungeon, type ThemeLayout } from "../dungeon/generator";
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

async function roomCanvas(theme: LevelTheme, kind: "combat" | "shop"): Promise<HTMLCanvasElement> {
  const dungeon = generateDungeon(kind === "shop" ? 9 : 4, [5, 6], layoutFor(theme));
  const room = kind === "shop" ? dungeon.start : (dungeon.rooms.find((r) => r.type === "combat") ?? dungeon.start);
  const pad = 2;
  const canvas = document.createElement("canvas");
  canvas.width = (room.w + pad * 2) * TILE;
  canvas.height = (room.h + pad * 2) * TILE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#05070c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
  const atlas = theme.atlas ? BIOME_ATLASES[theme.atlas] : undefined;
  if (atlas) {
    const image = await loadImage(atlas.imageUrl);
    const closed = new Set(dungeon.doors.filter((d) => d.roomId === room.id).map((d) => `${d.x},${d.y}`));
    drawAtlasDungeon(ctx, image, atlas, dungeon, 4, closed);
    const props = dungeon.props.filter((p) => p.roomId === room.id).sort((a, b) => a.y - b.y);
    for (const p of props) {
      const def = biomePropDef(p.name);
      const w = def?.size[0] ?? TILE, h = def?.size[1] ?? TILE;
      const lift = p.layer === "ground" ? 18 : 0;
      drawAtlasProp(ctx, image, atlas, p.name, p.x * TILE, (p.y + 1) * TILE - h - lift, w, h);
    }
  }
  if (kind === "combat") {
    const brush = canvasBrush(ctx);
    paintNeonShot(brush, theme.fx.player, theme.fx.core, (room.cx + 1.2) * TILE, (room.cy + 0.6) * TILE, -0.35, 1.8);
    paintNeonShot(brush, theme.fx.amber, theme.fx.core, (room.cx + 2.4) * TILE, (room.cy - 0.4) * TILE, 0.15, 1.6);
    paintNeonShot(brush, theme.fx.enemy, theme.fx.core, (room.cx - 2.2) * TILE, (room.cy + 1.6) * TILE, 2.5, 1.6);
    paintSlash(brush, theme.fx.melee, theme.fx.core, room.cx * TILE, (room.cy + 1.2) * TILE, -0.2, 128);
    brush.line((room.cx - 4) * TILE, (room.cy - 1) * TILE, (room.cx + 4) * TILE, (room.cy - 3) * TILE, theme.fx.telegraph, 4, 0.95);
  }
  ctx.restore();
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

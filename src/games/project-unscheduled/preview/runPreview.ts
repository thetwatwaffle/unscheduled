/**
 * Stand-alone visual preview of the biome painters. Used to screenshot combat,
 * shop and a second theme without loading private game art.
 */
import { TILE } from "../config";
import { generateDungeon, type ThemeLayout } from "../dungeon/generator";
import { canvasBrush, paintCrate, paintDungeon, paintNeonShot, paintPillar, paintShop, paintSlash } from "../dungeon/paint";
import { COVER_PILLAR, LEVEL_THEMES, type LevelTheme } from "../levelTheme";

const PREVIEW_LAYOUT: ThemeLayout = {
  scatter: [
    { name: "crate", w: 1, h: 1, weight: 4, solid: true },
    { name: "barrel", w: 1, h: 1, weight: 3, solid: true },
    { name: COVER_PILLAR, w: 1, h: 1, weight: 3, solid: true },
  ],
  cover: [
    { name: "crate", w: 1, h: 1, weight: 4, solid: true },
    { name: "barrel", w: 1, h: 1, weight: 3, solid: true },
    { name: COVER_PILLAR, w: 1, h: 1, weight: 3, solid: true },
  ],
  wallDecor: [],
  water: false,
  waterDecor: [],
  farmPlants: [],
};

function roomCanvas(theme: LevelTheme, kind: "combat" | "shop"): HTMLCanvasElement {
  const dungeon = generateDungeon(kind === "shop" ? 9 : 4, [5, 6], PREVIEW_LAYOUT);
  const room = dungeon.rooms.find((r) => r.type === (kind === "shop" ? "start" : "combat")) ?? dungeon.start;
  const pad = 2;
  const canvas = document.createElement("canvas");
  canvas.width = (room.w + pad * 2) * TILE;
  canvas.height = (room.h + pad * 2) * TILE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#05070c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const brush = canvasBrush(ctx);
  ctx.save();
  ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
  const closed = new Set(dungeon.doors.filter((d) => d.roomId === room.id).map((d) => `${d.x},${d.y}`));
  paintDungeon(brush, dungeon, theme, 4, closed);
  if (kind === "combat") {
    for (const p of dungeon.props.filter((prop) => prop.roomId === room.id)) {
      const x = p.x * TILE + 32, y = (p.y + 1) * TILE;
      if (p.name === COVER_PILLAR) paintPillar(brush, theme, x, y);
      else paintCrate(brush, theme, x, y);
    }
    paintNeonShot(brush, theme.fx.player, theme.fx.core, (room.cx + 1.2) * TILE, (room.cy + 0.6) * TILE, -0.35, 1.8);
    paintNeonShot(brush, theme.fx.amber, theme.fx.core, (room.cx + 2.4) * TILE, (room.cy - 0.4) * TILE, 0.15, 1.6);
    paintNeonShot(brush, theme.fx.enemy, theme.fx.core, (room.cx - 2.2) * TILE, (room.cy + 1.6) * TILE, 2.5, 1.6);
    paintSlash(brush, theme.fx.melee, theme.fx.core, room.cx * TILE, (room.cy + 1.2) * TILE, -0.2, 128);
    brush.line((room.cx - 4) * TILE, (room.cy - 1) * TILE, (room.cx + 4) * TILE, (room.cy - 3) * TILE, theme.fx.telegraph, 4, 0.95);
  } else {
    paintShop(brush, theme, room);
  }
  ctx.restore();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(`${theme.name} · ${kind}`, 18, 28);
  return canvas;
}

export function mountPreview(root: HTMLElement): void {
  root.replaceChildren();
  root.style.background = "#05070c";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.gap = "16px";
  root.style.padding = "16px";
  const shots: [LevelTheme, "combat" | "shop", string][] = [
    [LEVEL_THEMES.slateVault, "combat", "combat-slate"],
    [LEVEL_THEMES.slateVault, "shop", "shop-slate"],
    [LEVEL_THEMES.mossLab, "combat", "combat-moss"],
  ];
  for (const [theme, kind, id] of shots) {
    const canvas = roomCanvas(theme, kind);
    canvas.id = id;
    canvas.style.width = `${canvas.width}px`;
    canvas.style.maxWidth = "100%";
    canvas.style.height = "auto";
    canvas.style.border = "1px solid #334155";
    root.append(canvas);
  }
}

declare global {
  interface Window { mountUnscheduledPreview?: typeof mountPreview }
}
window.mountUnscheduledPreview = mountPreview;

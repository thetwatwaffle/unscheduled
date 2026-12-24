/**
 * Visual preview of the biome painters and pixel-art atlases.
 */
import { BIOME_ATLASES, KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "../biomeAtlas";
import { FLOOR_TRAPS, isBreakfastHazard, wafflePhaseAt } from "../breakfastHazards";
import { CHEST_ATLAS_FRAMES, CHESTS_ATLAS_URL, type ChestId } from "../chestsAtlas";
import { chestFrameName } from "../chests";
import { TILE } from "../config";
import { drawAtlasDungeon, drawAtlasProp, drawCoverTile, drawSouthCaps, HIGH_COVER, LOW_COVER_H, MODULAR_COVER } from "../dungeon/atlasDraw";
import { dressBiomeRooms } from "../dungeon/biomeDress";
import { Cell, generateDungeon, type Dungeon, type Room, type ThemeLayout } from "../dungeon/generator";
import { bindHazardAtlas, paintBreakfastHazard, paintHazardPatch } from "../dungeon/hazardPaint";
import { HAZARD_ATLAS_URL } from "../hazardAtlas";
import { WEAPON_ATLAS_ENTRIES, WEAPON_ATLAS_FRAMES, WEAPONS_ATLAS_URL, weaponHoldOffset, weaponNeon } from "../weaponsAtlas";
import { canvasBrush, paintNeonShot, paintSlash } from "../dungeon/paint";
import { surfacesOnHost, tabletopPose } from "../dungeon/tabletop";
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
  const kit = atlas.id === "office" ? OFFICE_KIT : KITCHEN_KIT;
  const props = dungeon.props.filter((p) => p.roomId === room.id);
  // Flush floor traps sit on the ground before every Y-sorted entity.
  for (const p of props) {
    if (!FLOOR_TRAPS.has(p.name)) continue;
    paintBreakfastHazard(ctx, p.name, p.x * TILE, (p.y + 1) * TILE, p.name === "waffle_griddle_trap" ? "active" : wafflePhaseAt(2600), 2600);
  }
  const objects = props.filter((p) => (p.layer !== "ground" || p.name.startsWith("pedestal_") || (isBreakfastHazard(p.name) && !FLOOR_TRAPS.has(p.name)))).sort((a, b) => a.y - b.y || a.x - b.x);
  const theme = atlas.id === "office" ? LEVEL_THEMES.modernOffice : LEVEL_THEMES.breakfastKitchen;
  const cells = new Set<string>();
  for (const p of props) {
    if (!MODULAR_COVER.has(p.name)) continue;
    const span = p.name === "island_block" || p.name === "cubicle_desk" ? 2 : 1;
    for (let i = 0; i < span; i++) cells.add(`${p.x + i},${p.y}`);
  }
  type DrawItem = { base: number; x: number; draw: () => void };
  const items: DrawItem[] = [];
  for (const key of cells) {
    const [cx, cy] = key.split(",").map(Number) as [number, number];
    const high = props.some((p) => (p.name === "counter_block" || p.name === "cubicle_block") && p.x === cx && p.y === cy);
    items.push({ base: (cy + 1) * TILE, x: cx, draw: () => drawCoverTile(ctx, cells, cx, cy, theme, cx * TILE, cy * TILE, high) });
  }
  for (const p of objects) {
    if (MODULAR_COVER.has(p.name)) {
      items.push({
        base: (p.y + 1) * TILE + 0.2,
        x: p.x,
        draw: () => {
          const hosted = surfacesOnHost(props, p, kit.surface);
          hosted.forEach((item, index) => {
            const itemDef = biomePropDef(item.name);
            const iw = Math.max(28, (itemDef?.size[0] ?? 36) * 0.78);
            const ih = Math.max(24, (itemDef?.size[1] ?? 32) * 0.78);
            const pose = tabletopPose(p, index, hosted.length);
            drawAtlasProp(ctx, image, atlas, item.name, pose.x - iw / 2, pose.y - ih - 10, iw, ih);
          });
        },
      });
      continue;
    }
    items.push({
      base: (p.y + 1) * TILE,
      x: p.x,
      draw: () => {
        const def = biomePropDef(p.name);
        let w = def?.size[0] ?? TILE, h = def?.size[1] ?? TILE;
        if (shop && p.name === "shop_counter") { w = 220; h = 124; }
        if (shop && p.name.startsWith("pedestal_")) { w = 56; h = 88; }
        if (!shop && p.layer === "object") h = HIGH_COVER.has(p.name) ? Math.round(TILE * 1.48) : Math.max(h, LOW_COVER_H);
        const left = p.x * TILE + (p.name.startsWith("pedestal_") ? (TILE - w) / 2 : 0);
        if (def?.destructible) {
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.beginPath();
          ctx.ellipse(left + w / 2, (p.y + 1) * TILE - 4, w * 0.38, 6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (isBreakfastHazard(p.name)) {
          if (FLOOR_TRAPS.has(p.name)) return;
          const foot = (p.y + 1) * TILE;
          paintBreakfastHazard(ctx, p.name, p.x * TILE, foot, wafflePhaseAt(2600), 2600);
          return;
        }
        drawAtlasProp(ctx, image, atlas, p.name, left, (p.y + 1) * TILE - h, w, h);
        if (p.layer !== "object") return;
        const hosted = surfacesOnHost(props, p, kit.surface);
        hosted.forEach((item, index) => {
          const itemDef = biomePropDef(item.name);
          const iw = Math.max(28, (itemDef?.size[0] ?? 36) * 0.78);
          const ih = Math.max(24, (itemDef?.size[1] ?? 32) * 0.78);
          const pose = tabletopPose(p, index, hosted.length);
          drawAtlasProp(ctx, image, atlas, item.name, pose.x - iw / 2, pose.y - ih, iw, ih);
        });
      },
    });
  }
  if (!shop && atlas.id === "kitchen" && room.w === 14 && room.h === 12) {
    const px = (room.x + 3) * TILE + TILE / 2;
    const foot = (room.y + 6) * TILE;
    items.push({
      base: foot,
      x: room.x + 3,
      draw: () => {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath();
        ctx.ellipse(px, foot - 2, 16, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2c14e";
        ctx.fillRect(px - 10, foot - 46, 20, 28);
        ctx.fillStyle = "#f6d7b0";
        ctx.fillRect(px - 8, foot - 62, 16, 16);
        ctx.fillStyle = "#2a3140";
        ctx.fillRect(px - 9, foot - 18, 7, 16);
        ctx.fillRect(px + 2, foot - 18, 7, 16);
        // Half-shield on the cover edge facing the room, plus a gold trim on the nearby island.
        ctx.strokeStyle = "#f0c36a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px - 22, foot - 28, 10, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.strokeStyle = "rgba(240,195,106,0.9)";
        ctx.strokeRect((room.x + 0) * TILE + 2, (room.y + 4) * TILE - 18, TILE * 2 - 4, 8);
      },
    });
  }
  items.sort((a, b) => a.base - b.base || a.x - b.x);
  for (const item of items) item.draw();
  drawSouthCaps(ctx, dungeon);
}

type Shot = "combat" | "shop" | "pocket" | "hallway" | "boss" | "hazards" | "weapons" | "chests";

function shapedRoom(w: number, h: number, doors: "east" | "both" | "south", kit: typeof KITCHEN_KIT): { dungeon: Dungeon; room: Room } {
  const pad = 2;
  const width = w + pad * 2, height = h + pad * 2;
  const cells = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (x >= pad && y >= pad && x < pad + w && y < pad + h ? Cell.Floor : Cell.Wall)));
  const room: Room = { id: 0, type: doors === "south" && h === 16 ? "boss" : "combat", gx: 0, gy: 0, x: pad, y: pad, w, h, cx: pad + Math.floor(w / 2), cy: pad + Math.floor(h / 2), links: [] };
  const doorCells: Dungeon["doors"] = [];
  const add = (x: number, y: number, orient: "h" | "v") => {
    doorCells.push({ roomId: 0, x, y, orient });
    const row = cells[y];
    if (row) row[x] = Cell.Floor;
  };
  if (doors === "east" || doors === "both") {
    add(room.x + room.w, room.cy - 1, "v");
    add(room.x + room.w, room.cy, "v");
  }
  if (doors === "both") {
    add(room.x - 1, room.cy - 1, "v");
    add(room.x - 1, room.cy, "v");
  }
  if (doors === "south") {
    add(room.cx - 1, room.y + room.h, "h");
    add(room.cx, room.y + room.h, "h");
  }
  const dungeon: Dungeon = { width, height, cells, rooms: [room], doors: doorCells, props: [], start: room, exit: room };
  dressBiomeRooms(dungeon, kit, () => 0.5);
  return { dungeon, room };
}

async function roomCanvas(theme: LevelTheme, kind: Shot): Promise<HTMLCanvasElement> {
  const atlas = theme.atlas ? BIOME_ATLASES[theme.atlas] : undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !atlas) return canvas;
  const image = await loadImage(atlas.imageUrl);
  bindHazardAtlas(await loadImage(HAZARD_ATLAS_URL));

  if (kind === "weapons") return weaponShowcase();
  if (kind === "hazards") return hazardShowcase(theme);
  if (kind === "chests") return chestShowcase(theme);
  if (kind === "shop") {
    const { dungeon, room } = compactShop();
    const kit = theme.atlas === "office" ? OFFICE_KIT : KITCHEN_KIT;
    dungeon.props.push(
      { name: kit.shopCounter, x: room.cx - 1, y: room.y + 1, layer: "object", roomId: 0 },
      { name: "pancakes", x: room.cx, y: room.y + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_cyan", x: room.cx - 3, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_gold", x: room.cx, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: "pedestal_magenta", x: room.cx + 3, y: room.cy + 1, layer: "ground", roomId: 0 },
      { name: kit.corner.find((n) => n === "syrup_barrel" || n === "potted_plant") ?? kit.corner[0] ?? "crate", x: room.x + 1, y: room.y + room.h - 1, layer: "object", roomId: 0 },
      { name: kit.corner.find((n) => n === "syrup_barrel" || n === "potted_plant") ?? kit.corner[0] ?? "crate", x: room.x + room.w - 2, y: room.y + room.h - 1, layer: "object", roomId: 0 },
    );
    const pad = 1;
    canvas.width = (room.w + pad * 2) * TILE;
    canvas.height = (room.h + pad * 2) * TILE;
    ctx.fillStyle = "#0d111a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
    drawAtlasDungeon(ctx, image, atlas, dungeon, 4, new Set(dungeon.doors.map((d) => `${d.x},${d.y}`)), theme);
    drawProps(ctx, image, atlas, dungeon, room, true);
    ctx.restore();
  } else if (kind === "pocket" || kind === "hallway" || kind === "boss") {
    const kit = theme.atlas === "office" ? OFFICE_KIT : KITCHEN_KIT;
    const built = kind === "pocket" ? shapedRoom(10, 10, "east", kit)
      : kind === "hallway" ? shapedRoom(12, 10, "both", kit)
      : shapedRoom(14, 16, "south", kit);
    const { dungeon, room } = built;
    const pad = 1;
    canvas.width = (room.w + pad * 2) * TILE;
    canvas.height = (room.h + pad * 2) * TILE;
    ctx.fillStyle = "#0d111a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
    drawAtlasDungeon(ctx, image, atlas, dungeon, 4, new Set(dungeon.doors.map((d) => `${d.x},${d.y}`)), theme);
    drawProps(ctx, image, atlas, dungeon, room, false);
    ctx.restore();
  } else {
    const seed = theme.atlas === "office" ? 5 : 3;
    const dungeon = generateDungeon(seed, [5, 6], layoutFor(theme));
    const room = dungeon.rooms.find((r) => r.type === "combat" && r.w === 14 && r.h === 12) ?? dungeon.rooms.find((r) => r.type === "combat") ?? dungeon.start;
    // Authored combat rooms show all four gates so the door lanes can be checked.
    for (const [x, y, orient] of [
      [room.cx - 1, room.y - 1, "h"], [room.cx, room.y - 1, "h"],
      [room.cx - 1, room.y + room.h, "h"], [room.cx, room.y + room.h, "h"],
      [room.x - 1, room.cy - 1, "v"], [room.x - 1, room.cy, "v"],
      [room.x + room.w, room.cy - 1, "v"], [room.x + room.w, room.cy, "v"],
    ] as const) {
      if (!dungeon.doors.some((d) => d.roomId === room.id && d.x === x && d.y === y)) dungeon.doors.push({ roomId: room.id, x, y, orient });
    }
    const pad = 1;
    canvas.width = (room.w + pad * 2) * TILE;
    canvas.height = (room.h + pad * 2) * TILE;
    ctx.fillStyle = "#0d111a";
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

async function hazardShowcase(theme: LevelTheme): Promise<HTMLCanvasElement> {
  const atlas = theme.atlas ? BIOME_ATLASES[theme.atlas] : undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !atlas) return canvas;
  const image = await loadImage(atlas.imageUrl);
  bindHazardAtlas(await loadImage(HAZARD_ATLAS_URL));
  const kit = KITCHEN_KIT;
  const built = shapedRoom(14, 12, "south", kit);
  const { dungeon, room } = built;
  const pad = 1;
  canvas.width = (room.w + pad * 2) * TILE;
  canvas.height = (room.h + pad * 2) * TILE;
  ctx.fillStyle = "#0d111a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE);
  drawAtlasDungeon(ctx, image, atlas, dungeon, 4, new Set(dungeon.doors.map((d) => `${d.x},${d.y}`)), theme);
  // Active FX sit on the floor before the Y-sorted props.
  paintHazardPatch(ctx, "maple", (room.x + 6.5) * TILE, (room.y + 4.2) * TILE, 70, 2600);
  paintHazardPatch(ctx, "steam", (room.x + 3.5) * TILE, (room.y + 4.6) * TILE, 58, 2600);
  paintHazardPatch(ctx, "foam", (room.x + 10.5) * TILE, (room.y + 3.6) * TILE, 62, 2600);
  paintHazardPatch(ctx, "grease", (room.x + 10.5) * TILE, (room.y + 7.6) * TILE, 54, 2600);
  drawProps(ctx, image, atlas, dungeon, room, false);
  // A walker stands on the waffle trap so the floor layer is visibly under the body.
  const trap = dungeon.props.find((p) => p.name === "waffle_griddle_trap" && p.roomId === room.id);
  if (trap) {
    const px = trap.x * TILE + TILE / 2;
    const foot = (trap.y + 1) * TILE - 6;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(px, foot - 2, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(px - 10, foot - 46, 20, 28);
    ctx.fillStyle = "#f6d7b0";
    ctx.fillRect(px - 8, foot - 62, 16, 16);
    ctx.fillStyle = "#2a3140";
    ctx.fillRect(px - 9, foot - 18, 7, 16);
    ctx.fillRect(px + 2, foot - 18, 7, 16);
  }
  ctx.restore();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Breakfast Kitchen · hazards", 18, 28);
  return canvas;
}

async function chestShowcase(theme: LevelTheme): Promise<HTMLCanvasElement> {
  const atlas = theme.atlas ? BIOME_ATLASES[theme.atlas] : undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !atlas) return canvas;
  const image = await loadImage(atlas.imageUrl);
  const chests = await loadImage(CHESTS_ATLAS_URL);
  bindHazardAtlas(await loadImage(HAZARD_ATLAS_URL));
  const kit = KITCHEN_KIT;
  const built = shapedRoom(14, 12, "south", kit);
  const { dungeon, room } = built;
  const pad = 1;
  canvas.width = (room.w + pad * 2) * TILE;
  canvas.height = (room.h + pad * 2) * TILE + 36;
  ctx.fillStyle = "#0d111a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate((pad - room.x) * TILE, (pad - room.y) * TILE + 20);
  drawAtlasDungeon(ctx, image, atlas, dungeon, 4, new Set(dungeon.doors.map((d) => `${d.x},${d.y}`)), theme);
  const ids: ChestId[] = ["lunchbox_chest", "breakfast_special_chest", "grand_slam_chest"];
  const spots = ids.flatMap((id, i) => [
    { id, frame: 0, x: room.x + 2 + i * 4, y: room.y + 3 },
    { id, frame: 4, x: room.x + 2 + i * 4, y: room.y + 8 },
  ]);
  dungeon.props = dungeon.props.filter((p) => !spots.some((s) => Math.abs(p.x - s.x) <= 1 && Math.abs(p.y - s.y) <= 1));
  drawProps(ctx, image, atlas, dungeon, room, false);
  for (const spot of spots) {
    const cx = spot.x * TILE + TILE / 2;
    const foot = (spot.y + 1) * TILE;
    drawChest(ctx, chests, spot.id, spot.frame, cx, foot);
    if (spot.frame === 4) {
      goldenBurst(ctx, cx, foot - 36);
      drawLootPop(ctx, cx, foot - 10);
    }
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(spot.frame === 0 ? "closed" : "open", cx - 22, foot + 16);
  }
  ctx.restore();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Treasure chests · closed and open", 18, 28);
  return canvas;
}

function drawChest(ctx: CanvasRenderingContext2D, image: HTMLImageElement, id: ChestId, frame: number, cx: number, foot: number): void {
  const name = chestFrameName(id, frame);
  const rect = CHEST_ATLAS_FRAMES[name];
  if (!rect) return;
  const w = TILE;
  const h = Math.round(TILE * (rect.h / rect.w));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.beginPath();
  ctx.ellipse(cx, foot - 3, w * 0.36, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, cx - w / 2, foot - h, w, h);
  ctx.restore();
}

function goldenBurst(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    ctx.fillStyle = i % 2 === 0 ? "#ffe066" : "#fff4c2";
    ctx.fillRect(x + Math.cos(a) * 26 - 2, y + Math.sin(a) * 16 - 2, 5, 5);
  }
  ctx.restore();
}

function drawLootPop(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = "#f6d365";
  ctx.beginPath();
  ctx.arc(x - 18, y - 22, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7dd3fc";
  ctx.beginPath();
  ctx.arc(x + 4, y - 30, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fb7185";
  ctx.fillRect(x + 16, y - 28, 10, 8);
}

async function weaponShowcase(): Promise<HTMLCanvasElement> {
  const image = await loadImage(WEAPONS_ATLAS_URL);
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#10141c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const ids = Object.keys(WEAPON_ATLAS_ENTRIES);
  ids.forEach((id, i) => {
    const entry = WEAPON_ATLAS_ENTRIES[id];
    if (!entry) return;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const ox = 36 + col * 680;
    const oy = 64 + row * 250;
    ctx.fillStyle = "#1b2433";
    ctx.fillRect(ox, oy, 650, 230);
    const idle = entry.frames[0] ?? id;
    const firing = entry.frames[Math.min(entry.frames.length - 1, entry.frames.length > 1 ? 2 : 0)] ?? idle;
    const hold = weaponHoldOffset(id);
    // Aim to the right: the spoon bowl and the bow stave should face the shot line.
    drawWeaponFrame(ctx, image, idle, ox + 90, oy + 120, hold, 1.35);
    drawWeaponFrame(ctx, image, firing, ox + 250, oy + 120, hold, 1.35);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox + 300, oy + 120);
    ctx.lineTo(ox + 430, oy + 120);
    ctx.stroke();
    const neon = weaponNeon(id) ?? 0xffffff;
    const hex = `#${neon.toString(16).padStart(6, "0")}`;
    if (entry.dualWield && entry.offhandFrame) {
      drawWeaponFrame(ctx, image, entry.offhandFrame, ox + 250, oy + 158, hold - 0.45, 1.35);
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(ox + 360, oy + 118, 42, -1.05, 0.55);
      ctx.stroke();
      ctx.strokeStyle = "#5ce1ff";
      ctx.beginPath();
      ctx.arc(ox + 372, oy + 132, 42, 0.2, 1.7);
      ctx.stroke();
    } else {
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(ox + 360, oy + 118, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ox + 330, oy + 118);
      ctx.lineTo(ox + 410, oy + 118);
      ctx.stroke();
    }
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(entry.name, ox + 24, oy + 32);
    ctx.font = "16px sans-serif";
    ctx.fillText(`idle ${idle}   fire ${firing}`, ox + 24, oy + 210);
  });
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("D2 signature weapons in action", 18, 32);
  return canvas;
}

function drawWeaponFrame(ctx: CanvasRenderingContext2D, image: HTMLImageElement, frameName: string, x: number, y: number, angle: number, scale = 1): void {
  const frame = WEAPON_ATLAS_FRAMES[frameName];
  if (!frame) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, (-frame.w * scale) / 2, (-frame.h * scale) / 2, frame.w * scale, frame.h * scale);
  ctx.restore();
}

export async function mountPreview(root: HTMLElement): Promise<void> {
  root.replaceChildren();
  root.style.background = "#0d111a";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.gap = "16px";
  root.style.padding = "16px";
  const shots: [LevelTheme, Shot, string][] = [
    [LEVEL_THEMES.breakfastKitchen, "hazards", "hazards-showcase"],
    [LEVEL_THEMES.breakfastKitchen, "chests", "chests-showcase"],
    [LEVEL_THEMES.breakfastKitchen, "weapons", "signature-weapons"],
    [LEVEL_THEMES.breakfastKitchen, "combat", "combat-kitchen"],
    [LEVEL_THEMES.breakfastKitchen, "pocket", "room-10x10-right-door"],
    [LEVEL_THEMES.breakfastKitchen, "hallway", "room-10x12-hallway"],
    [LEVEL_THEMES.breakfastKitchen, "boss", "room-16x14-boss"],
    [LEVEL_THEMES.modernOffice, "boss", "room-16x14-boss-office"],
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

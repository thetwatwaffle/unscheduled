/**
 * Visual preview of the biome painters and pixel-art atlases.
 */
import { BIOME_ATLASES, KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "../biomeAtlas";
import { FLOOR_TRAPS, isBreakfastHazard, wafflePhaseAt } from "../breakfastHazards";
import { CHEST_ATLAS_FRAMES, CHESTS_ATLAS_URL, type ChestId } from "../chestsAtlas";
import { chestFrameName, chestScale } from "../chests";
import { TILE } from "../config";
import { drawAtlasDungeon, drawAtlasProp, drawCoverTile, drawSouthCaps, HIGH_COVER, LOW_COVER_H, MODULAR_COVER } from "../dungeon/atlasDraw";
import { dressBiomeRooms } from "../dungeon/biomeDress";
import { Cell, generateDungeon, type Dungeon, type Room, type ThemeLayout } from "../dungeon/generator";
import { bindHazardAtlas, hazardDrawSize, paintBreakfastHazard, paintHazardPatch } from "../dungeon/hazardPaint";
import { HAZARD_ANIM_FRAMES, HAZARD_ATLAS_URL, hazardAnimStrip, hazardFrame, hazardIdleFrame, isHazardAtlasProp } from "../hazardAtlas";
import { WEAPON_ATLAS_ENTRIES, WEAPON_ATLAS_FRAMES, WEAPONS_ATLAS_URL, cinnamonArrowFrames, weaponHoldOffset, weaponNeon } from "../weaponsAtlas";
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
        if (isBreakfastHazard(p.name) || isHazardAtlasProp(p.name)) {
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

type Shot = "combat" | "shop" | "pocket" | "hallway" | "boss" | "fight" | "proc-combat" | "proc-hallway" | "proc-pocket" | "hazards" | "weapons" | "chests" | "hazard-anims";

function shapedRoom(w: number, h: number, doors: "east" | "both" | "south" | "all", kit: typeof KITCHEN_KIT, forceProcedural = false): { dungeon: Dungeon; room: Room } {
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
  if (doors === "east" || doors === "both" || doors === "all") {
    add(room.x + room.w, room.cy - 1, "v");
    add(room.x + room.w, room.cy, "v");
  }
  if (doors === "both" || doors === "all") {
    add(room.x - 1, room.cy - 1, "v");
    add(room.x - 1, room.cy, "v");
  }
  if (doors === "south" || doors === "all") {
    add(room.cx - 1, room.y + room.h, "h");
    add(room.cx, room.y + room.h, "h");
  }
  if (doors === "all") {
    add(room.cx - 1, room.y - 1, "h");
    add(room.cx, room.y - 1, "h");
  }
  const dungeon: Dungeon = { width, height, cells, rooms: [room], doors: doorCells, props: [], start: room, exit: room };
  dressBiomeRooms(dungeon, kit, () => 0.5, forceProcedural);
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
  if (kind === "hazard-anims") return hazardAnimShowcase();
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
  } else if (kind === "combat" || kind === "pocket" || kind === "hallway" || kind === "boss" || kind === "fight" || kind === "proc-combat" || kind === "proc-hallway" || kind === "proc-pocket") {
    const kit = theme.atlas === "office" ? OFFICE_KIT : KITCHEN_KIT;
    const built = kind === "pocket" ? shapedRoom(10, 10, "east", kit)
      : kind === "fight" ? shapedRoom(10, 8, "south", kit)
      : kind === "hallway" ? shapedRoom(12, 10, "both", kit)
      : kind === "proc-pocket" ? shapedRoom(10, 10, "east", kit, true)
      : kind === "proc-hallway" ? shapedRoom(12, 10, "both", kit, true)
      : kind === "proc-combat" ? shapedRoom(14, 12, "all", kit, true)
      : kind === "combat" ? shapedRoom(14, 12, "all", kit)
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
    if (spot.frame === 0) {
      const tier = spot.id === "lunchbox_chest" ? "small 0.80x" : spot.id === "breakfast_special_chest" ? "medium 1.05x" : "large 1.35x";
      ctx.fillText(tier, cx - 36, foot + 32);
    }
  }
  ctx.restore();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Treasure chests · small / medium / large", 18, 28);
  return canvas;
}

function drawChest(ctx: CanvasRenderingContext2D, image: HTMLImageElement, id: ChestId, frame: number, cx: number, foot: number): void {
  const name = chestFrameName(id, frame);
  const rect = CHEST_ATLAS_FRAMES[name];
  if (!rect) return;
  const scale = chestScale(id);
  const w = TILE * scale;
  const h = Math.round(w * (rect.h / rect.w));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.beginPath();
  ctx.ellipse(cx, foot - 3, w * 0.36, 6 * scale, 0, 0, Math.PI * 2);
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

async function hazardAnimShowcase(): Promise<HTMLCanvasElement> {
  const image = await loadImage(HAZARD_ATLAS_URL);
  bindHazardAtlas(image);
  const canvas = document.createElement("canvas");
  canvas.width = 1480;
  canvas.height = 760;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#10141c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rows = [
    { name: "whipped_cream_canister", title: "Whipped cream canister · explosion" },
    { name: "espresso_tank", title: "Espresso tank · explosion" },
    { name: "syrup_barrel_explosive", title: "Explosive syrup barrel · explosion" },
    { name: "syrup_barrel_regular", title: "Regular syrup barrel · shatter" },
  ];
  rows.forEach((row, i) => {
    const oy = 56 + i * 172;
    ctx.fillStyle = "#1b2433";
    ctx.fillRect(20, oy, 1440, 160);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(row.title, 36, oy + 24);
    const strip = [hazardIdleFrame(row.name), ...(hazardAnimStrip(row.name) ?? [])];
    strip.forEach((frameName, fi) => {
      const frame = hazardFrame(frameName);
      if (!frame) return;
      const size = hazardDrawSize(row.name, frame);
      const x = 48 + fi * 128;
      const foot = oy + 142;
      ctx.fillStyle = "rgba(0,0,0,0.34)";
      ctx.beginPath();
      ctx.ellipse(x + 48, foot - 3, Math.max(16, size.w * 0.32), 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, x + 48 - size.w / 2, foot - size.h, size.w, size.h);
    });
  });
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(`Standing hazard explosions and barrel shatter · idle + ${HAZARD_ANIM_FRAMES} frames`, 18, 32);
  return canvas;
}

async function weaponShowcase(): Promise<HTMLCanvasElement> {
  const image = await loadImage(WEAPONS_ATLAS_URL);
  const canvas = document.createElement("canvas");
  canvas.width = 1480;
  canvas.height = 1180;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#10141c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cards: { id: string; title: string; frames: string[]; hold?: number }[] = [
    { id: "milk_wizard", title: "Spoon Staff slam", frames: ["milk_wizard_0", "milk_wizard_slam_2", "milk_wizard_slam_4", "milk_wizard_slam_7", "milk_wizard_slam_9"], hold: weaponHoldOffset("milk_wizard") },
    { id: "bambi_bacon", title: "Bacon Rifle fire", frames: ["bambi_bacon_0", "bambi_bacon_fire_1", "bambi_bacon_fire_2", "bambi_bacon_fire_3", "bambi_bacon_fire_4"] },
    { id: "cinnamon_roll_randy", title: "Cinnamon Bow draw", frames: ["cinnamon_roll_randy_0", "cinnamon_roll_randy_draw_2", "cinnamon_roll_randy_draw_4", "cinnamon_roll_randy_draw_6", "cinnamon_roll_randy_draw_11"] },
    { id: "sunnyside_shinobi", title: "Dual Sunnyside Katanas", frames: ["sunnyside_shinobi_main", "sunnyside_shinobi_main_slash_2", "sunnyside_shinobi_offhand", "sunnyside_shinobi_offhand_slash_2", "sunnyside_shinobi_main_slash_3"] },
  ];
  cards.forEach((card, i) => {
    const ox = 28 + (i % 2) * 726;
    const oy = 56 + Math.floor(i / 2) * 280;
    ctx.fillStyle = "#1b2433";
    ctx.fillRect(ox, oy, 700, 260);
    const hold = card.hold ?? 0;
    card.frames.forEach((frame, fi) => {
      drawWeaponFrame(ctx, image, frame, ox + 80 + fi * 124, oy + 140, hold, 1.15);
    });
    const neon = weaponNeon(card.id) ?? 0xffffff;
    ctx.strokeStyle = `#${neon.toString(16).padStart(6, "0")}`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ox + 620, oy + 140, 36, -1.1, 0.7);
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(card.title, ox + 20, oy + 32);
  });

  const arrows = cinnamonArrowFrames();
  ctx.fillStyle = "#1b2433";
  ctx.fillRect(28, 628, 1424, 250);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Cinnamon-Stick Arrow · flight and impact", 48, 662);
  const arrowFrames = [
    arrows?.hero, arrows?.right, arrows?.flight[2], arrows?.flight[4],
    arrows?.impact[0], arrows?.impact[1], arrows?.impact[2], arrows?.impact[3],
  ].filter((name): name is string => Boolean(name));
  arrowFrames.forEach((frame, i) => {
    drawWeaponFrame(ctx, image, frame, 110 + i * 170, 770, 0, 1.2);
  });

  const ids = Object.keys(WEAPON_ATLAS_ENTRIES).filter((id) => !cards.some((card) => card.id === id));
  ids.forEach((id, i) => {
    const entry = WEAPON_ATLAS_ENTRIES[id];
    if (!entry) return;
    const ox = 28 + i * 360;
    const oy = 900;
    ctx.fillStyle = "#1b2433";
    ctx.fillRect(ox, oy, 344, 250);
    const idle = entry.frames[0] ?? id;
    const firing = entry.frames[Math.min(entry.frames.length - 1, entry.frames.length > 1 ? 2 : 0)] ?? idle;
    drawWeaponFrame(ctx, image, idle, ox + 90, oy + 130, 0, 1.2);
    drawWeaponFrame(ctx, image, firing, ox + 230, oy + 130, 0, 1.2);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(entry.name, ox + 16, oy + 28);
  });

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("Upgraded signature weapon animations", 18, 32);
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
    [LEVEL_THEMES.breakfastKitchen, "hazard-anims", "hazard-anim-showcase"],
    [LEVEL_THEMES.breakfastKitchen, "chests", "chests-showcase"],
    [LEVEL_THEMES.breakfastKitchen, "weapons", "signature-weapons"],
    [LEVEL_THEMES.breakfastKitchen, "combat", "combat-kitchen"],
    [LEVEL_THEMES.breakfastKitchen, "fight", "room-10x8-south-door"],
    [LEVEL_THEMES.breakfastKitchen, "pocket", "room-10x10-right-door"],
    [LEVEL_THEMES.breakfastKitchen, "hallway", "room-10x12-hallway"],
    [LEVEL_THEMES.breakfastKitchen, "boss", "room-16x14-boss"],
    [LEVEL_THEMES.breakfastKitchen, "proc-combat", "proc-kitchen-14x12"],
    [LEVEL_THEMES.breakfastKitchen, "proc-hallway", "proc-kitchen-12x10"],
    [LEVEL_THEMES.breakfastKitchen, "proc-pocket", "proc-kitchen-10x10"],
    [LEVEL_THEMES.modernOffice, "boss", "room-16x14-boss-office"],
    [LEVEL_THEMES.modernOffice, "combat", "combat-office"],
    [LEVEL_THEMES.modernOffice, "proc-combat", "proc-office-14x12"],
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

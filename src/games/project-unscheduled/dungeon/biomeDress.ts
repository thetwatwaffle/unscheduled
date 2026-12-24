/**
 * Semantic room dressing for a biome kit: wall appliances, corner accents,
 * alcove partition walls, surface-only clutter, and a shop counter.
 * Phaser-free.
 */
import { biomePropDef, type BiomeKit } from "../biomeAtlas";
import { Cell, roomConnected, type Dungeon, type PropSpawn, type Room, type ScatterProp } from "./generator";
import { hostSurfaceFor, isSurfaceHost } from "./tabletop";

const scatterOf = (name: string): ScatterProp => {
  const def = biomePropDef(name);
  return { name, w: def?.footprint[0] ?? 1, h: def?.footprint[1] ?? 1, weight: 1, solid: def?.blocksMovement !== false };
};

type Put = (room: Room, name: string, x: number, y: number, layer?: PropSpawn["layer"], enforceConnect?: boolean) => boolean;

/** D2's 14×12 combat grammar: solid door flanks, corner breakable squares, centre barrel cluster. */
function dressAuthoredCombat(room: Room, kit: BiomeKit, put: Put, props: PropSpawn[]): void {
  const at = (lx: number, ly: number): [number, number] => [room.x + lx, room.y + ly];
  const place = (name: string, lx: number, ly: number) => {
    const [x, y] = at(lx, ly);
    put(room, name, x, y, "object", false);
  };
  const kitchen = kit.atlas === "kitchen";
  const pillar = kitchen ? "counter_block" : "cubicle_block";
  const island = kitchen ? "island_block" : "cubicle_desk";
  const crate = kitchen ? "crate" : "banker_boxes";
  const cereal = kitchen ? "cereal_boxes" : "banker_boxes";
  const barrel = kitchen ? "syrup_barrel" : "banker_boxes";

  for (const [lx, ly] of [[5, 0], [8, 0], [5, 1], [8, 1], [5, 10], [8, 10], [5, 11], [8, 11], [5, 5], [8, 5]] as const) {
    place(pillar, lx, ly);
  }
  place(island, 0, 4);
  place(island, 0, 7);
  place(island, 12, 4);
  place(island, 12, 7);

  for (const [lx, ly] of [[1, 1], [2, 1], [1, 2], [2, 2], [11, 9], [12, 9], [11, 10], [12, 10]] as const) place(crate, lx, ly);
  for (const [lx, ly] of [[11, 1], [12, 1], [11, 2], [12, 2], [1, 9], [2, 9], [1, 10], [2, 10]] as const) place(cereal, lx, ly);

  const barrels: [number, number][] = [
    [4, 3], [6, 3], [7, 3], [9, 3],
    [4, 4], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4],
    [4, 5], [6, 5], [7, 5], [9, 5],
    [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6],
    [4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7],
    [5, 8], [8, 8],
  ];
  for (const [lx, ly] of barrels) {
    const explosive = kitchen && ((lx === 6 && ly === 3) || (lx === 7 && ly === 6));
    place(explosive ? "syrup_barrel_explosive" : barrel, lx, ly);
  }
  if (kitchen) {
    place("espresso_tank", 3, 4);
    place("whipped_cream_canister", 10, 3);
    props.push({ name: "waffle_griddle_trap", x: room.x + 3, y: room.y + 6, layer: "ground", roomId: room.id });
    props.push({ name: "toaster_mine", x: room.x + 10, y: room.y + 5, layer: "ground", roomId: room.id });
    props.push({ name: "grease_fryer", x: room.x + 10, y: room.y + 7, layer: "ground", roomId: room.id });
  }

  const tops: [string, number, number][] = kitchen
    ? [
      ["pancakes", 5, 0], ["eggs_bacon", 8, 0], ["mug_blue", 5, 1], ["syrup_jug", 8, 1],
      ["pancakes", 5, 10], ["syrup_jug", 8, 10], ["toaster", 5, 11], ["mug_checkered", 8, 11],
      ["mug_blue", 0, 4], ["syrup_jug", 1, 4], ["toaster", 0, 7], ["eggs_bacon", 1, 7],
      ["utensils", 12, 4], ["eggs_bacon", 13, 4], ["utensils", 12, 7], ["mug_blue", 13, 7],
      ["mug_checkered", 5, 5], ["syrup_jug", 8, 5],
    ]
    : [
      ["laptop_1", 5, 0], ["stapler_2", 8, 0], ["mug_white", 5, 1], ["sticky_notes", 8, 1],
      ["laptop_2", 5, 10], ["sticky_notes", 8, 10], ["mug_dark", 5, 11], ["mug_white", 8, 11],
      ["mug_white", 0, 4], ["sticky_notes", 1, 4], ["mug_dark", 0, 7], ["stapler_2", 1, 7],
      ["laptop_1", 12, 4], ["stapler_1", 13, 4], ["laptop_2", 12, 7], ["mug_dark", 13, 7],
      ["mug_white", 5, 5], ["papers", 8, 5],
    ];
  for (const [name, lx, ly] of tops) {
    const [x, y] = at(lx, ly);
    props.push({ name, x, y, layer: "ground", roomId: room.id });
  }
}

type KitNames = { pillar: string; island: string; crate: string; cereal: string; barrel: string; kitchen: boolean };

/** Pocket rooms keep D2's cover, then add a couple of kitchen traps on open floor. */
function placeKitchenTraps(room: Room, props: PropSpawn[], flip: boolean): void {
  const lx = (x: number) => (flip ? room.w - 1 - x : x);
  const barrel = props.find((p) => p.roomId === room.id && p.name === "syrup_barrel");
  if (barrel) barrel.name = "syrup_barrel_explosive";
  props.push({ name: "waffle_griddle_trap", x: room.x + lx(5), y: room.y + 4, layer: "ground", roomId: room.id });
  props.push({ name: "toaster_mine", x: room.x + lx(6), y: room.y + 5, layer: "ground", roomId: room.id });
}

function kitNames(kit: BiomeKit): KitNames {
  const kitchen = kit.atlas === "kitchen";
  return {
    kitchen,
    pillar: kitchen ? "counter_block" : "cubicle_block",
    island: kitchen ? "island_block" : "cubicle_desk",
    crate: kitchen ? "crate" : "banker_boxes",
    cereal: kitchen ? "cereal_boxes" : "banker_boxes",
    barrel: kitchen ? "syrup_barrel" : "banker_boxes",
  };
}

function doorSide(dungeon: Dungeon, room: Room): "east" | "west" | "north" | "south" {
  const doors = dungeon.doors.filter((d) => d.roomId === room.id);
  if (doors.some((d) => d.x === room.x + room.w)) return "east";
  if (doors.some((d) => d.x === room.x - 1)) return "west";
  if (doors.some((d) => d.y === room.y + room.h)) return "south";
  if (doors.some((d) => d.y === room.y - 1)) return "north";
  return "east";
}

/** Place authored pieces. Island hosts are 2 tiles wide, so tops sit on both cells. */
function placeAuthored(
  room: Room,
  names: KitNames,
  put: Put,
  props: PropSpawn[],
  pieces: { name: string; lx: number; ly: number }[],
): void {
  const tops: [string, number, number][] = [];
  const food = names.kitchen
    ? ["pancakes", "mug_blue", "syrup_jug", "toaster", "eggs_bacon", "mug_checkered", "utensils"]
    : ["laptop_1", "mug_white", "sticky_notes", "stapler_2", "laptop_2", "mug_dark", "papers"];
  let n = 0;
  for (const piece of pieces) {
    put(room, piece.name, room.x + piece.lx, room.y + piece.ly, "object", false);
    const wide = piece.name === names.island;
    const cells = wide ? [piece.lx, piece.lx + 1] : [piece.lx];
    for (const lx of cells) {
      const item = food[n % food.length] as string;
      n++;
      tops.push([item, lx, piece.ly]);
    }
  }
  for (const [name, lx, ly] of tops) {
    props.push({ name, x: room.x + lx, y: room.y + ly, layer: "ground", roomId: room.id });
  }
}

/** 10×10 single-door pocket. Layout is authored for an east door, then mirrored to the real door. */
function dressCompact(dungeon: Dungeon, room: Room, kit: BiomeKit, put: Put, props: PropSpawn[]): void {
  const names = kitNames(kit);
  const side = doorSide(dungeon, room);
  const east: { name: string; lx: number; ly: number }[] = [
    { name: names.pillar, lx: 7, ly: 3 }, { name: names.pillar, lx: 7, ly: 6 },
    { name: names.island, lx: 0, ly: 2 }, { name: names.island, lx: 0, ly: 7 },
    { name: names.crate, lx: 1, ly: 1 }, { name: names.crate, lx: 2, ly: 1 },
    { name: names.cereal, lx: 1, ly: 8 }, { name: names.cereal, lx: 2, ly: 8 },
    { name: names.barrel, lx: 4, ly: 2 }, { name: names.barrel, lx: 5, ly: 2 },
    { name: names.barrel, lx: 4, ly: 7 }, { name: names.barrel, lx: 5, ly: 7 },
    { name: names.crate, lx: 3, ly: 3 }, { name: names.crate, lx: 3, ly: 6 },
  ];
  const south: { name: string; lx: number; ly: number }[] = [
    { name: names.pillar, lx: 3, ly: 7 }, { name: names.pillar, lx: 6, ly: 7 },
    { name: names.island, lx: 1, ly: 0 }, { name: names.island, lx: 7, ly: 0 },
    { name: names.crate, lx: 1, ly: 1 }, { name: names.crate, lx: 1, ly: 2 },
    { name: names.cereal, lx: 8, ly: 1 }, { name: names.cereal, lx: 8, ly: 2 },
    { name: names.barrel, lx: 2, ly: 4 }, { name: names.barrel, lx: 2, ly: 5 },
    { name: names.barrel, lx: 7, ly: 4 }, { name: names.barrel, lx: 7, ly: 5 },
    { name: names.crate, lx: 3, ly: 3 }, { name: names.crate, lx: 6, ly: 3 },
  ];
  const span = (name: string) => (name === names.island ? 2 : 1);
  const pieces = side === "east" ? east
    : side === "west" ? east.map((piece) => ({ ...piece, lx: room.w - span(piece.name) - piece.lx }))
    : side === "south" ? south
    : south.map((piece) => ({ ...piece, ly: room.h - 1 - piece.ly }));
  placeAuthored(room, names, put, props, pieces);
  if (names.kitchen) placeKitchenTraps(room, props, side === "west" || side === "north");
}

/** Hallway: flanking islands on the long walls, staggered cover off the travel lane. */
function dressHallway(room: Room, kit: BiomeKit, put: Put, props: PropSpawn[]): void {
  const names = kitNames(kit);
  const horizontal = room.w === 12 && room.h === 10;
  const pieces: { name: string; lx: number; ly: number }[] = horizontal
    ? [
      { name: names.island, lx: 2, ly: 0 }, { name: names.island, lx: 5, ly: 0 }, { name: names.island, lx: 8, ly: 0 },
      { name: names.island, lx: 2, ly: 9 }, { name: names.island, lx: 5, ly: 9 }, { name: names.island, lx: 8, ly: 9 },
      { name: names.pillar, lx: 3, ly: 2 }, { name: names.pillar, lx: 8, ly: 7 },
      { name: names.crate, lx: 4, ly: 2 }, { name: names.barrel, lx: 7, ly: 2 },
      { name: names.crate, lx: 4, ly: 7 }, { name: names.barrel, lx: 7, ly: 7 },
    ]
    : [
      { name: names.island, lx: 0, ly: 2 }, { name: names.island, lx: 0, ly: 5 }, { name: names.island, lx: 0, ly: 8 },
      { name: names.island, lx: 8, ly: 2 }, { name: names.island, lx: 8, ly: 5 }, { name: names.island, lx: 8, ly: 8 },
      { name: names.pillar, lx: 2, ly: 3 }, { name: names.pillar, lx: 7, ly: 8 },
      { name: names.crate, lx: 2, ly: 6 }, { name: names.barrel, lx: 7, ly: 4 },
      { name: names.crate, lx: 2, ly: 9 }, { name: names.barrel, lx: 7, ly: 9 },
    ];
  placeAuthored(room, names, put, props, pieces);
  if (names.kitchen) {
    const barrel = props.find((p) => p.roomId === room.id && p.name === "syrup_barrel");
    if (barrel) barrel.name = "syrup_barrel_explosive";
    props.push({ name: "waffle_griddle_trap", x: room.x + 5, y: room.y + 5, layer: "ground", roomId: room.id });
    props.push({ name: "toaster_mine", x: room.x + 6, y: room.y + 4, layer: "ground", roomId: room.id });
    put(room, "espresso_tank", room.x + 2, room.y + 5, "object", false);
  }
}

/**
 * D2's 14×16 boss arena, south door only.
 * Kitchen names from the Level Rule Maker map onto the bundled atlas:
 * island → island_block, cereal → cereal_boxes, k_crate → crate, k_barrel → syrup_barrel,
 * syrup_bottle → syrup_jug, k_mug → mug_checkered. Office mirrors the same tiles.
 */
function dressBossArena(room: Room, kit: BiomeKit, put: Put, props: PropSpawn[]): void {
  const kitchen = kit.atlas === "kitchen";
  const island = kitchen ? "island_block" : "cubicle_desk";
  const stove = kitchen ? "stove" : "printer";
  const counter = kitchen ? "counter_block" : "cubicle_block";
  const cereal = kitchen ? "cereal_boxes" : "banker_boxes";
  const crate = kitchen ? "crate" : "banker_boxes";
  const barrel = kitchen ? "syrup_barrel" : "banker_boxes";
  const place = (name: string, lx: number, ly: number) => {
    put(room, name, room.x + lx, room.y + ly, "object", false);
  };
  const top = (name: string, lx: number, ly: number) => {
    props.push({ name, x: room.x + lx, y: room.y + ly, layer: "ground", roomId: room.id });
  };

  place(island, 0, 0);
  place(stove, 2, 0);
  place(counter, 4, 0);
  place(counter, 9, 0);
  place(stove, 10, 0);
  place(island, 12, 0);
  // Wall-only sconces sit on the north wall above the open tiles, so the floor stays clear.
  props.push({ name: "sconce", x: room.x + 5, y: room.y - 1, layer: "wall", roomId: room.id });
  props.push({ name: "sconce", x: room.x + 8, y: room.y - 1, layer: "wall", roomId: room.id });

  if (kitchen) {
    top("waffle_iron", 0, 0);
    top("syrup_jug", 1, 0);
    top("milk_carton", 4, 0);
    top("butter", 9, 0);
    top("mug_checkered", 12, 0);
    top("toaster", 13, 0);
  } else {
    top("laptop_1", 0, 0);
    top("mug_white", 1, 0);
    top("sticky_notes", 4, 0);
    top("papers", 9, 0);
    top("mug_dark", 12, 0);
    top("laptop_2", 13, 0);
  }

  const cerealSpots: [number, number][] = [
    [0, 2], [2, 2], [11, 2], [13, 2],
    [1, 3], [3, 3], [10, 3], [12, 3],
    [0, 4], [2, 4], [11, 4], [13, 4],
    [3, 5], [10, 5],
  ];
  const crateSpots: [number, number][] = [
    [4, 7], [9, 7],
    [1, 8], [3, 8], [10, 8], [12, 8],
    [0, 9], [2, 9], [11, 9], [13, 9],
    [1, 10], [3, 10], [10, 10], [12, 10],
  ];
  const barrelSpots: [number, number][] = [
    [4, 12], [9, 12],
    [1, 13], [2, 13], [3, 13], [10, 13], [11, 13], [12, 13],
    [1, 14], [2, 14], [3, 14], [10, 14], [11, 14], [12, 14],
  ];
  for (const [lx, ly] of cerealSpots) place(cereal, lx, ly);
  for (const [lx, ly] of crateSpots) place(crate, lx, ly);
  for (const [lx, ly] of barrelSpots) place(barrel, lx, ly);
}

export function dressBiomeRooms(dungeon: Dungeon, kit: BiomeKit, rng: () => number): void {
  const { cells, rooms, props } = dungeon;
  const taken = new Set(props.map((p) => `${p.x},${p.y}`));
  const blocked = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T;

  const put = (room: Room, name: string, x: number, y: number, layer: PropSpawn["layer"] = "object", enforceConnect = true): boolean => {
    const s = scatterOf(name);
    const mine: string[] = [];
    for (let yy = y - s.h + 1; yy <= y; yy++) for (let xx = x; xx < x + s.w; xx++) {
      if (cells[yy]?.[xx] !== Cell.Floor || taken.has(key(xx, yy))) return false;
      mine.push(key(xx, yy));
    }
    const solid = layer === "object" && s.solid !== false;
    const base = solid ? Array.from({ length: s.w }, (_, i) => key(x + i, y)) : [];
    for (const k of base) blocked.add(k);
    if (solid && enforceConnect && !roomConnected(room, cells, blocked)) {
      for (const k of base) blocked.delete(k);
      return false;
    }
    for (const k of mine) taken.add(k);
    props.push({ name, x, y, layer, roomId: room.id });
    return true;
  };

  const inLane = (room: Room, x: number, y: number) =>
    (x >= room.cx - 1 && x <= room.cx + 1) || (y >= room.cy - 1 && y <= room.cy + 1);

  const nearDoor = (room: Room, x: number, y: number) =>
    (Math.abs(x - room.cx) <= 2 && (y <= room.y + 1 || y >= room.y + room.h - 2))
    || (Math.abs(y - room.cy) <= 2 && (x <= room.x + 1 || x >= room.x + room.w - 2));

  const occupiesLane = (room: Room, name: string, x: number, y: number) => {
    const s = scatterOf(name);
    for (let yy = y - s.h + 1; yy <= y; yy++) for (let xx = x; xx < x + s.w; xx++) {
      if (inLane(room, xx, yy) || nearDoor(room, xx, yy)) return true;
    }
    return false;
  };

  const placeCover = (room: Room, name: string, x: number, y: number): boolean => {
    if (occupiesLane(room, name, x, y)) return false;
    return put(room, name, x, y);
  };

  const wallSpots = (room: Room, name: string): [number, number][] => {
    const s = scatterOf(name);
    const spots: [number, number][] = [];
    for (let x = room.x + 1; x <= room.x + room.w - 1 - s.w; x++) {
      const y = room.y + s.h - 1;
      if (!nearDoor(room, x, y) && Math.abs(x + Math.floor(s.w / 2) - room.cx) > 2) spots.push([x, y]);
    }
    for (let y = room.y + s.h; y <= room.y + room.h - 2; y++) {
      if (!nearDoor(room, room.x, y)) spots.push([room.x, y]);
      const east = room.x + room.w - s.w;
      if (!nearDoor(room, east, y)) spots.push([east, y]);
    }
    for (let x = room.x + 1; x <= room.x + room.w - 1 - s.w; x++) {
      const y = room.y + room.h - 1;
      if (!nearDoor(room, x, y) && Math.abs(x - room.cx) > 2) spots.push([x, y]);
    }
    return spots;
  };

  for (const room of rooms) {
    const shaped = room.type === "boss"
      || (room.w === 10 && room.h === 10)
      || (room.w === 12 && room.h === 10)
      || (room.w === 10 && room.h === 12)
      || (room.type === "combat" && room.w === 14 && room.h === 12);
    if (room.type === "boss") {
      dressBossArena(room, kit, put, props);
    } else if (room.w === 10 && room.h === 10) {
      dressCompact(dungeon, room, kit, put, props);
    } else if ((room.w === 12 && room.h === 10) || (room.w === 10 && room.h === 12)) {
      dressHallway(room, kit, put, props);
    } else if (room.type === "combat" && room.w === 14 && room.h === 12) {
      dressAuthoredCombat(room, kit, put, props);
    } else if (room.type === "combat") {
      // Non-authored rooms keep a simple island pair so older maps still have cover.
      const solid = kit.solidCover[0];
      if (solid) {
        put(room, solid, room.x + 3, room.cy - 3);
        put(room, solid, room.x + room.w - 5, room.cy + 3);
      }
    }

    if (room.type !== "combat" && !shaped) {
      for (const name of kit.wall) {
        const spots = wallSpots(room, name);
        for (let tries = 0; tries < 10 && spots.length > 0; tries++) {
          const i = Math.floor(rng() * spots.length);
          const spot = spots.splice(i, 1)[0];
          if (spot && put(room, name, spot[0], spot[1])) break;
        }
      }

      const corners: [number, number][] = [
        [room.x + 1, room.y + 2],
        [room.x + room.w - 2, room.y + 2],
        [room.x + 1, room.y + room.h - 1],
        [room.x + room.w - 2, room.y + room.h - 1],
      ];
      const cornerName = kit.corner.find((name) => name === "potted_plant" || name === "syrup_barrel") ?? kit.corner[0];
      for (const [x, y] of corners) {
        if (!cornerName || nearDoor(room, x, y) || inLane(room, x, y)) continue;
        put(room, cornerName, x, y);
      }
    }

    if (room.type === "shop" || room.type === "start") {
      put(room, kit.shopCounter, room.cx - 1, room.y + 1);
      const counter = props.find((p) => p.roomId === room.id && p.name === kit.shopCounter);
      if (counter && kit.surface.length > 0) {
        props.push({ name: pick(kit.surface), x: counter.x + 1, y: counter.y, layer: "ground", roomId: room.id });
      }
      kit.pedestals.forEach((name, i) => {
        props.push({ name, x: room.cx - 2 + i * 2, y: room.cy + 1, layer: "ground", roomId: room.id });
      });
    }
  }

  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i];
    if (!p || !kit.surface.includes(p.name)) continue;
    if (!hostSurfaceFor(props, p)) props.splice(i, 1);
  }
}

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

/** D2's updated 14×12 combat grammar: island cook-line, L-counter corners, barrel X-cluster. */
function dressAuthoredCombat(room: Room, kit: BiomeKit, put: Put, props: PropSpawn[]): void {
  const at = (lx: number, ly: number): [number, number] => [room.x + lx, room.y + ly];
  const place = (name: string, lx: number, ly: number, layer: PropSpawn["layer"] = "object") => {
    const [x, y] = at(lx, ly);
    put(room, name, x, y, layer, false);
  };
  const kitchen = kit.atlas === "kitchen";
  const cornerSolid = kitchen ? "counter_block" : "cubicle_block";
  const wingBreak = kitchen ? "crate" : "banker_boxes";
  const cornerBreak = kitchen ? "cereal_boxes" : "potted_plant";
  const cluster = kitchen ? "syrup_barrel" : "banker_boxes";
  const flank = kitchen ? "cereal_boxes" : "banker_boxes";

  if (kitchen) {
    place("island_block", 0, 0);
    place("stove", 2, 0);
    place("island_block", 4, 0);
    place("island_block", 8, 0);
    place("stove", 10, 0);
    place("island_block", 12, 0);
    place("espresso", 5, 11);
    place("espresso", 8, 11);
  } else {
    place("filing_cabinet", 0, 0);
    place("printer", 1, 0);
    place("water_cooler", 3, 0);
    place("filing_cabinet", 4, 0);
    place("water_cooler", 5, 0);
    place("filing_cabinet", 8, 0);
    place("printer", 9, 0);
    place("water_cooler", 11, 0);
    place("filing_cabinet", 12, 0);
    place("water_cooler", 13, 0);
    place("water_cooler", 5, 11);
    place("filing_cabinet", 8, 11);
  }

  place(cornerBreak, 1, 1);
  place(cornerBreak, 12, 1);
  place(cornerBreak, 1, 10);
  place(cornerBreak, 12, 10);

  for (const x of [0, 1, 2]) {
    place(wingBreak, x, 3);
    place(wingBreak, x, 8);
  }
  for (const x of [11, 12, 13]) {
    place(wingBreak, x, 3);
    place(wingBreak, x, 8);
  }

  // L-shaped solid corners from D2's JSON. East lower corner leaves (9,8) clear.
  for (const [lx, ly] of [[4, 2], [3, 3], [4, 3], [9, 2], [9, 3], [10, 3], [3, 8], [4, 8], [4, 9], [10, 8], [9, 9], [10, 9]] as const) {
    place(cornerSolid, lx, ly);
  }

  for (const [lx, ly] of [[6, 5], [7, 5], [6, 6], [7, 6], [5, 4], [8, 4], [5, 7], [8, 7]] as const) {
    place(cluster, lx, ly);
  }
  for (const [lx, ly] of [[3, 5], [3, 6], [10, 5], [10, 6]] as const) {
    place(flank, lx, ly);
  }

  const tops: [string, number, number][] = kitchen
    ? [
      ["utensils", 1, 0], ["eggs_bacon", 4, 0], ["mug_blue", 5, 0],
      ["mug_checkered", 8, 0], ["eggs_bacon", 9, 0], ["utensils", 12, 0],
      ["syrup_jug", 9, 3], ["pancakes", 10, 3],
      ["pancakes", 3, 8], ["syrup_jug", 4, 8],
    ]
    : [
      ["laptop_1", 9, 3], ["stapler_2", 10, 3],
      ["mug_white", 3, 8], ["sticky_notes", 4, 8],
      ["laptop_2", 10, 8],
    ];
  for (const [name, lx, ly] of tops) {
    const [x, y] = at(lx, ly);
    props.push({ name, x, y, layer: "ground", roomId: room.id });
  }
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
    if (room.type === "combat" && room.w === 14 && room.h === 12) {
      dressAuthoredCombat(room, kit, put, props);
    } else if (room.type === "combat") {
      // Non-authored rooms keep a simple island pair so older maps still have cover.
      const solid = kit.solidCover[0];
      if (solid) {
        put(room, solid, room.x + 3, room.cy - 3);
        put(room, solid, room.x + room.w - 5, room.cy + 3);
      }
    }

    if (room.type !== "combat") {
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

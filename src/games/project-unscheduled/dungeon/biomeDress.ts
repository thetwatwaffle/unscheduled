/**
 * Semantic room dressing for a biome kit: saved D2 layouts, rule-based
 * procedural combat rooms, wall appliances, and shop counters.
 * Phaser-free.
 */
import { biomePropDef, type BiomeKit } from "../biomeAtlas";
import { applySavedLayout, type Put } from "./applyLayout";
import { Cell, roomConnected, type Dungeon, type PropSpawn, type Room, type ScatterProp } from "./generator";
import { KITCHEN_BOSS_LAYOUT, savedLayoutFor } from "./levelLayouts";
import { dressProceduralRoom } from "./proceduralDress";
import { doorApronTiles, solidBlocked } from "./roomRules";
import { hostSurfaceFor } from "./tabletop";

const scatterOf = (name: string): ScatterProp => {
  const def = biomePropDef(name);
  return { name, w: def?.footprint[0] ?? 1, h: def?.footprint[1] ?? 1, weight: 1, solid: def?.blocksMovement !== false };
};

function addKitchenHazards(dungeon: Dungeon, room: Room, props: PropSpawn[], put: Put): void {
  const barrel = props.find((p) => p.roomId === room.id && (p.name === "syrup_barrel_regular" || p.name === "syrup_barrel"));
  if (barrel) barrel.name = "syrup_barrel_explosive";
  const apron = doorApronTiles(dungeon, room);
  const blocked = solidBlocked(props, room);
  const taken = new Set(props.filter((p) => p.roomId === room.id).map((p) => `${p.x},${p.y}`));
  const spots: [number, number][] = [];
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      const key = `${x},${y}`;
      if (taken.has(key) || apron.has(key) || blocked.has(key)) continue;
      spots.push([x, y]);
    }
  }
  const take = (prefer?: [number, number]): [number, number] | undefined => {
    if (prefer) {
      const hit = spots.findIndex(([x, y]) => x === room.x + prefer[0] && y === room.y + prefer[1]);
      if (hit >= 0) return spots.splice(hit, 1)[0];
    }
    return spots.shift();
  };
  const traps: { name: string; prefer: [number, number] }[] = [
    { name: "waffle_griddle_trap", prefer: [3, 6] },
    { name: "toaster_mine", prefer: [10, 5] },
    { name: "grease_fryer", prefer: [10, 7] },
  ];
  for (const trap of traps) {
    const spot = take(trap.prefer);
    if (!spot) break;
    props.push({ name: trap.name, x: spot[0], y: spot[1], layer: "ground", roomId: room.id });
    taken.add(`${spot[0]},${spot[1]}`);
  }
  for (const hazard of [
    { name: "espresso_tank", prefer: [3, 4] as [number, number] },
    { name: "whipped_cream_canister", prefer: [10, 3] as [number, number] },
  ]) {
    const spot = take(hazard.prefer);
    if (!spot) break;
    put(room, hazard.name, spot[0], spot[1], "object", false);
  }
}

export function dressBiomeRooms(dungeon: Dungeon, kit: BiomeKit, rng: () => number, forceProcedural = false): void {
  const { cells, rooms, props } = dungeon;
  const taken = new Set(props.map((p) => `${p.x},${p.y}`));
  const blocked = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T;

  const put: Put = (room, name, x, y, layer = "object", enforceConnect = true) => {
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

  for (const room of rooms) {
    const boss = room.type === "boss";
    const saved = savedLayoutFor(kit.atlas, room.w, room.h, boss)
      ?? (boss && room.w === 14 && room.h === 16 ? KITCHEN_BOSS_LAYOUT : undefined);
    const combatLike = room.type === "combat" || room.type === "start" || boss;

    if (saved && combatLike && !forceProcedural) {
      applySavedLayout(dungeon, room, saved, kit, put, props);
      if (kit.atlas === "kitchen" && room.type !== "boss") addKitchenHazards(dungeon, room, props, put);
    } else if (combatLike) {
      dressProceduralRoom(dungeon, room, kit, put, props, rng);
    }

    if (room.type === "shop") {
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

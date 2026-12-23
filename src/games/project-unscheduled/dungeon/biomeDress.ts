/**
 * Semantic room dressing for a biome kit: wall appliances, corner accents,
 * connected tactical cover formations, surface-only clutter, and a shop counter.
 * Phaser-free.
 */
import { biomePropDef, type BiomeKit } from "../biomeAtlas";
import { Cell, roomConnected, type Dungeon, type PropSpawn, type Room, type ScatterProp } from "./generator";

const LANE = 2;

const scatterOf = (name: string): ScatterProp => {
  const def = biomePropDef(name);
  return { name, w: def?.footprint[0] ?? 1, h: def?.footprint[1] ?? 1, weight: 1, solid: def?.blocksMovement !== false };
};

export function dressBiomeRooms(dungeon: Dungeon, kit: BiomeKit, rng: () => number): void {
  const { cells, rooms, props } = dungeon;
  const taken = new Set(props.map((p) => `${p.x},${p.y}`));
  const blocked = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T;

  const put = (room: Room, name: string, x: number, y: number, layer: PropSpawn["layer"] = "object"): boolean => {
    const s = scatterOf(name);
    const mine: string[] = [];
    for (let yy = y - s.h + 1; yy <= y; yy++) for (let xx = x; xx < x + s.w; xx++) {
      if (cells[yy]?.[xx] !== Cell.Floor || taken.has(key(xx, yy))) return false;
      mine.push(key(xx, yy));
    }
    const solid = layer === "object" && s.solid !== false;
    const base = solid ? Array.from({ length: s.w }, (_, i) => key(x + i, y)) : [];
    for (const k of base) blocked.add(k);
    if (solid && !roomConnected(room, cells, blocked)) {
      for (const k of base) blocked.delete(k);
      return false;
    }
    for (const k of mine) taken.add(k);
    props.push({ name, x, y, layer, roomId: room.id });
    return true;
  };

  const inLane = (room: Room, x: number, y: number) =>
    (x >= room.cx - LANE && x <= room.cx + LANE - 1) || (y >= room.cy - LANE && y <= room.cy + LANE - 1);

  const clearOfDoor = (room: Room, x: number, y: number) =>
    !(Math.abs(x - room.cx) <= 2 && (y <= room.y + 1 || y >= room.y + room.h - 2))
    && !(Math.abs(y - room.cy) <= 2 && (x <= room.x + 1 || x >= room.x + room.w - 2));

  for (const room of rooms) {
    for (const name of kit.wall) {
      const spots: [number, number][] = [];
      for (let x = room.x + 1; x <= room.x + room.w - 3; x++) if (!inLane(room, x, room.y)) spots.push([x, room.y + scatterOf(name).h - 1]);
      for (let tries = 0; tries < 6 && spots.length > 0; tries++) {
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
    for (const [x, y] of corners) {
      if (kit.corner.length === 0 || inLane(room, x, y) || !clearOfDoor(room, x, y)) continue;
      put(room, pick(kit.corner), x, y);
    }

    if (room.type === "combat") {
      const hosts: PropSpawn[] = [];
      const solid = kit.solidCover[0] ?? kit.solidCover[1];
      const crate = kit.breakable[0];
      const box = kit.breakable[1] ?? kit.breakable[0];
      if (!solid || !crate) continue;
      const pattern = room.id % 3;

      const bar = (x: number, y: number, flank: string) => {
        const s = scatterOf(solid);
        if (inLane(room, x + 1, y) || !clearOfDoor(room, x, y)) return;
        if (!put(room, solid, x, y)) return;
        const placed = props[props.length - 1];
        if (placed) hosts.push(placed);
        put(room, flank, x - 1, y);
        put(room, flank, x + s.w, y);
      };

      if (pattern === 0) {
        // Four symmetrical cover bars framing the centre lane.
        bar(room.x + 3, room.cy - 3, crate);
        bar(room.cx + 3, room.cy - 3, box ?? crate);
        bar(room.x + 3, room.cy + 4, box ?? crate);
        bar(room.cx + 3, room.cy + 4, crate);
      } else if (pattern === 1) {
        // Two opposite L-walls.
        bar(room.x + 3, room.cy - 3, crate);
        put(room, crate, room.x + 3, room.cy - 2);
        put(room, box ?? crate, room.x + 3, room.cy - 1);
        bar(room.cx + 3, room.cy + 4, crate);
        put(room, crate, room.cx + 3 + scatterOf(solid).w - 1, room.cy + 5);
        put(room, box ?? crate, room.cx + 3 + scatterOf(solid).w - 1, room.cy + 6);
      } else {
        // Tight central cluster, offset from the exact middle so the lane stays open.
        const ox = room.cx - 4, oy = room.cy + 3;
        put(room, solid, ox, oy);
        const placed = props[props.length - 1];
        if (placed?.name === solid) hosts.push(placed);
        put(room, solid, ox + 4, oy);
        const second = props[props.length - 1];
        if (second?.name === solid) hosts.push(second);
        for (const [dx, dy] of [[-1, 0], [3, 0], [7, 0], [0, 1], [2, 1], [5, 1], [-1, -2], [7, -2]] as const) {
          put(room, (dx + dy) % 2 === 0 ? crate : (box ?? crate), ox + dx, oy + dy);
        }
      }

      // A few extra connected breakables so the room still drops energy and health.
      let have = props.filter((p) => p.roomId === room.id && kit.breakable.includes(p.name)).length;
      for (const host of [...hosts]) {
        if (have >= 8) break;
        if (put(room, crate, host.x, host.y + 1)) have++;
        if (have < 8 && put(room, box ?? crate, host.x + 1, host.y + 1)) have++;
      }

      for (const host of hosts) {
        if (!kit.hostSurface.includes(host.name) || kit.surface.length === 0) continue;
        props.push({ name: pick(kit.surface), x: host.x + 1, y: host.y, layer: "ground", roomId: room.id });
      }
      if (kit.chair) {
        for (const host of hosts) put(room, kit.chair, host.x + scatterOf(host.name).w, host.y);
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

  const hosts = props.filter((p) => kit.hostSurface.includes(p.name));
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i];
    if (!p || !kit.surface.includes(p.name)) continue;
    const onHost = hosts.some((h) => h.roomId === p.roomId && p.y === h.y && p.x >= h.x && p.x < h.x + (biomePropDef(h.name)?.footprint[0] ?? 1));
    if (!onHost) props.splice(i, 1);
  }
}

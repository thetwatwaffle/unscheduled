/**
 * Semantic room dressing for a biome kit: wall appliances, corner accents,
 * mid-room tactical cover, surface-only clutter, and a shop counter.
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
  const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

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

  for (const room of rooms) {
    // Wall appliances sit flush on the north and side walls, clear of the gates.
    for (const name of kit.wall) {
      const spots: [number, number][] = [];
      for (let x = room.x + 1; x <= room.x + room.w - 3; x++) if (!inLane(room, x, room.y)) spots.push([x, room.y + scatterOf(name).h - 1]);
      for (let y = room.y + 2; y <= room.y + room.h - 2; y++) {
        if (!inLane(room, room.x, y)) spots.push([room.x, y]);
        if (!inLane(room, room.x + room.w - 1, y)) spots.push([room.x + room.w - scatterOf(name).w, y]);
      }
      for (let tries = 0; tries < 8 && spots.length > 0; tries++) {
        const i = Math.floor(rng() * spots.length);
        const spot = spots.splice(i, 1)[0];
        if (spot && put(room, name, spot[0], spot[1])) break;
      }
    }

    // Corner accents.
    const corners: [number, number][] = [
      [room.x + 1, room.y + scatterOf(kit.corner[0] ?? "crate").h],
      [room.x + room.w - 2, room.y + 1],
      [room.x + 1, room.y + room.h - 1],
      [room.x + room.w - 2, room.y + room.h - 1],
    ];
    for (const [x, y] of corners) {
      if (kit.corner.length === 0 || inLane(room, x, y)) continue;
      put(room, pick(kit.corner), x, y);
    }

    if (room.type === "combat") {
      // Four-quadrant tactical islands, staggered so they never form one centre blob.
      const hosts: PropSpawn[] = [];
      const anchors: [number, number][] = [
        [room.x + 3, room.cy - 3],
        [room.cx + 3, room.y + 4],
        [room.x + 3, room.cy + 4],
        [room.cx + 3, room.cy + 4],
      ];
      for (const [ax, ay] of anchors) {
        const solid = pick(kit.solidCover);
        const s = scatterOf(solid);
        const x = Math.max(room.x + 2, Math.min(ax, room.x + room.w - s.w - 1));
        const y = Math.max(room.y + s.h, Math.min(ay, room.y + room.h - 2));
        if (inLane(room, x, y)) continue;
        if (put(room, solid, x, y)) {
          const placed = props[props.length - 1];
          if (placed) hosts.push(placed);
          if (kit.chair && rng() < 0.8) put(room, kit.chair, x + s.w, y, "object");
          // Breakable cover flanks the solid island.
          for (const [dx, dy] of [[-1, 0], [s.w, 0], [0, 1], [1, -s.h]] as const) {
            if (kit.breakable.length === 0) break;
            put(room, pick(kit.breakable), x + dx, y + dy);
          }
        }
      }

      // Fill the destructible quota so every combat room has 8-14 smashable props.
      if (room.type === "combat") {
        const quota = int(8, 14);
        let have = props.filter((p) => p.roomId === room.id && kit.breakable.includes(p.name)).length;
        for (let tries = 0; have < quota && tries < 80; tries++) {
          const x = int(room.x + 2, room.x + room.w - 3);
          const y = int(room.y + 2, room.y + room.h - 2);
          if (inLane(room, x, y)) continue;
          if (put(room, pick(kit.breakable), x, y)) have++;
        }
      }

      // Tabletop clutter only on islands, desks or the shop counter.
      for (const host of hosts) {
        if (!kit.hostSurface.includes(host.name) || kit.surface.length === 0) continue;
        const item = pick(kit.surface);
        props.push({ name: item, x: host.x, y: host.y, layer: "ground", roomId: room.id });
        if (rng() < 0.55) props.push({ name: pick(kit.surface), x: host.x + 1, y: host.y, layer: "ground", roomId: room.id });
      }
    }

    if (room.type === "shop" || room.type === "start") {
      put(room, kit.shopCounter, room.cx - 1, room.y + 1);
      const counter = props.find((p) => p.roomId === room.id && p.name === kit.shopCounter);
      if (counter && kit.surface.length > 0) {
        props.push({ name: pick(kit.surface), x: counter.x, y: counter.y, layer: "ground", roomId: room.id });
        props.push({ name: pick(kit.surface), x: counter.x + 1, y: counter.y, layer: "ground", roomId: room.id });
      }
      kit.pedestals.forEach((name, i) => {
        props.push({ name, x: room.cx - 2 + i * 2, y: room.cy + 1, layer: "ground", roomId: room.id });
      });
    }
  }

  // Drop any surface item that did not land on a host footprint.
  const hosts = props.filter((p) => kit.hostSurface.includes(p.name));
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i];
    if (!p || !kit.surface.includes(p.name)) continue;
    const onHost = hosts.some((h) => h.roomId === p.roomId && p.x >= h.x && p.x < h.x + (biomePropDef(h.name)?.footprint[0] ?? 1) && p.y === h.y);
    if (!onHost) props.splice(i, 1);
  }

}

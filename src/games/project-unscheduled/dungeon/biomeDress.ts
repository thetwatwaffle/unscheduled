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
    if (room.type === "combat") {
      const solid = kit.solidCover[0] ?? kit.solidCover[1];
      const crate = kit.breakable[0];
      const box = kit.breakable[1] ?? kit.breakable[0];
      const barrel = kit.breakable[2] ?? crate;
      if (solid && crate) {
        const hosts: PropSpawn[] = [];
        const solidW = scatterOf(solid).w;
        const solidH = scatterOf(solid).h;
        const door = 3;
        const smashables = [crate, box, barrel].filter((name): name is string => Boolean(name));
        const rememberSolid = () => {
          const placed = props[props.length - 1];
          if (placed && isSurfaceHost(placed.name)) hosts.push(placed);
        };

        /** Solid island/desk rows grow in from the west wall and stop before the alcove doorway. */
        const fillWest = (y: number) => {
          const inner = room.cx - door;
          let x = room.x;
          while (x + solidW <= inner) {
            if (!placeCover(room, solid, x, y)) break;
            rememberSolid();
            x += solidW;
          }
        };

        /** Solid island/desk rows grow in from the east wall and stop before the alcove doorway. */
        const fillEast = (y: number) => {
          const inner = room.cx + door;
          let right = room.x + room.w;
          while (right - solidW >= inner) {
            const x = right - solidW;
            if (!placeCover(room, solid, x, y)) break;
            rememberSolid();
            right = x;
          }
        };

        /** Breakables sit in an alcove pocket, flush with each other and clear of the centre cross. */
        const fillAlcove = (x0: number, yBottom: number, names: string[]) => {
          let x = x0;
          for (const name of names) {
            const w = scatterOf(name).w;
            const h = scatterOf(name).h;
            const y = Math.min(room.y + room.h - 1, Math.max(yBottom, room.y + h - 1));
            if (x + w - 1 >= room.x + room.w) break;
            placeCover(room, name, x, y);
            x += w;
          }
        };

        // 4-alcove cross: unbreakable islands/desks form the partition walls; breakables fill the pockets.
        const northY = Math.max(room.y + solidH + 1, room.cy - 4);
        const southY = Math.min(room.y + room.h - 2, room.cy + 4);
        fillWest(northY);
        fillEast(northY);
        fillWest(southY);
        fillEast(southY);

        const northPocket = northY - solidH;
        const southPocket = Math.min(room.y + room.h - 1, southY + 2);
        const westPocket = room.x;
        const eastPocket = room.x + room.w - 3;
        fillAlcove(westPocket, northPocket, [smashables[1] ?? crate, smashables[0] ?? crate, smashables[2] ?? crate]);
        fillAlcove(eastPocket, northPocket, [smashables[0] ?? crate, smashables[1] ?? crate, smashables[2] ?? crate]);
        fillAlcove(westPocket, southPocket, [smashables[2] ?? crate, smashables[0] ?? crate, smashables[1] ?? crate]);
        fillAlcove(eastPocket, southPocket, [smashables[1] ?? crate, smashables[2] ?? crate, smashables[0] ?? crate]);
        // Secondary smashables tucked against the alcove side of each solid wall.
        placeCover(room, smashables[0] ?? crate, room.x + 1, Math.min(room.y + room.h - 1, northPocket + 1));
        placeCover(room, smashables[2] ?? crate, room.x + room.w - 2, Math.min(room.y + room.h - 1, northPocket + 1));
        placeCover(room, smashables[1] ?? crate, room.x + 1, Math.max(room.y, southY + 1));
        placeCover(room, smashables[0] ?? crate, room.x + room.w - 2, Math.max(room.y, southY + 1));

        if (kit.chair) {
          for (const host of hosts) put(room, kit.chair, host.x + 1, host.y + 1);
        }

        for (const host of hosts) {
          if (kit.surface.length === 0) continue;
          const mid = host.x + Math.floor(scatterOf(host.name).w / 2);
          props.push({ name: pick(kit.surface), x: mid, y: host.y, layer: "ground", roomId: room.id });
        }
      }
    }

    for (const name of kit.wall) {
      const spots = wallSpots(room, name);
      for (let tries = 0; tries < 10 && spots.length > 0; tries++) {
        const i = Math.floor(rng() * spots.length);
        const spot = spots.splice(i, 1)[0];
        if (spot && put(room, name, spot[0], spot[1])) break;
      }
    }
    for (const name of kit.wall) {
      const spots = wallSpots(room, name);
      for (const spot of spots) {
        if (rng() > 0.35) continue;
        if (put(room, name, spot[0], spot[1])) break;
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

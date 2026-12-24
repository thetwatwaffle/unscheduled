/** The boss map: a small safe entry room, a short corridor with a gate, and one big arena with a few cover desks. No Phaser. */
import { dressBiomeRooms } from "./biomeDress";
import { Cell, CORRIDOR, MARGIN, type Dungeon, type PropSpawn, type Room, type ThemeLayout } from "./generator";

/** D2's boss arena: 16 tiles tall by 14 wide, one south door. */
export const BOSS_ROOM = { w: 14, h: 16 } as const;
const ENTRY = { w: 9, h: 7 } as const;
const GAP = 4;

export function generateBossRoom(layout: ThemeLayout): Dungeon {
  const width = BOSS_ROOM.w + MARGIN * 2;
  const height = BOSS_ROOM.h + GAP + ENTRY.h + MARGIN * 2;
  const cells: Cell[][] = Array.from({ length: height }, () => new Array<Cell>(width).fill(Cell.Wall));
  const carve = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const row = cells[y]; if (row) row[x] = Cell.Floor; }
  };
  const cx = MARGIN + Math.floor(BOSS_ROOM.w / 2);
  const arena: Room = { id: 1, type: "boss", gx: 0, gy: 0, x: MARGIN, y: MARGIN, w: BOSS_ROOM.w, h: BOSS_ROOM.h, cx, cy: MARGIN + Math.floor(BOSS_ROOM.h / 2), links: [0] };
  const ey = MARGIN + BOSS_ROOM.h + GAP;
  const start: Room = { id: 0, type: "start", gx: 0, gy: 1, x: cx - Math.floor(ENTRY.w / 2), y: ey, w: ENTRY.w, h: ENTRY.h, cx, cy: ey + Math.floor(ENTRY.h / 2), links: [1] };
  carve(arena.x, arena.y, arena.w, arena.h);
  carve(start.x, start.y, start.w, start.h);
  carve(cx - 1, arena.cy, CORRIDOR, start.cy - arena.cy + 1);
  // A 2-cell gate just outside each room, as on every other map.
  const doors = [cx - 1, cx].flatMap((x) => [
    { roomId: arena.id, x, y: arena.y + arena.h, orient: "h" as const },
    { roomId: start.id, x, y: start.y - 1, orient: "h" as const },
  ]);

  // Cover: a desk (or the theme's widest prop) in each quarter of the arena, clear of the middle.
  const cover = layout.scatter.find((s) => s.name === "desk") ?? [...layout.scatter].sort((a, b) => b.w - a.w)[0];
  const props: PropSpawn[] = [];
  if (cover) {
    for (const dx of [-4, 3]) for (const dy of [-4, 4]) props.push({ name: cover.name, x: cx + dx, y: arena.cy + dy, layer: "object", roomId: arena.id });
  }
  const sign = layout.wallDecor[0];
  if (sign) for (const dx of [-5, -3, 3, 5]) props.push({ name: sign, x: cx + dx, y: arena.y - 1, layer: "wall", roomId: arena.id });
  // Looks only: a marked-out ring in the middle of the arena, a mat under each desk and one where the player arrives.
  const patches = [
    { x: cx - 3, y: arena.cy - 3, w: 7, h: 7, style: 0 },
    ...[-4, 3].flatMap((dx) => [-4, 4].map((dy) => ({ x: cx + dx - 1, y: arena.cy + dy - 1, w: 4, h: 3, style: 1 }))),
    { x: start.cx - 1, y: start.cy - 1, w: 3, h: 3, style: 0 },
  ];

  // rooms[] is indexed by id.
  const dungeon: Dungeon = { width, height, cells, rooms: [start, arena], doors, props, start, exit: arena, patches };
  if (layout.kit) {
    // Authored boss sconces replace the generic wall signs.
    dungeon.props = [];
    dressBiomeRooms(dungeon, layout.kit, () => 0.5);
  }
  return dungeon;
}

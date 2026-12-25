/** Fixed, deliberately small interaction test. Not part of the procedural generator. */
import { TILE } from "../config";
import { Cell, type Dungeon, type Room, type PropSpawn } from "../dungeon/generator";

export const PROTOTYPE_W = 23;
export const PROTOTYPE_H = 15;
export const WALL_HEIGHT = 24; // screen-space projection; not collision height
export const WALL_CAP = 16;
export type Side = "N" | "E" | "S" | "W";
export type Edge = { x: number; y: number; side: Side };
export type GridPoint = { x: number; y: number };

export function prototypeDungeon(): Dungeon {
  const room: Room = { id: 0, type: "start", gx: 0, gy: 0, x:2, y:2, w:14, h:10, cx:9, cy:7, links:[] };
  const cells = Array.from({length:PROTOTYPE_H}, (_,y) => Array.from({length:PROTOTYPE_W}, (_,x): Cell =>
    (x >= 2 && x < 16 && y >= 2 && y < 12) || (x >= 16 && x < 21 && y >= 5 && y < 8) ? Cell.Floor : Cell.Wall));
  // Deliberately leave plenty of space around both sides of the tall cover.
  const props: PropSpawn[] = [
    { name:"barrel", x:5, y:5, layer:"object", roomId:0 },
    { name:"barrel", x:6, y:5, layer:"object", roomId:0 },
    { name:"barrel", x:5, y:6, layer:"object", roomId:0 },
    { name:"crate", x:11, y:8, layer:"object", roomId:0 },
    { name:"dumpster", x:10, y:4, layer:"object", roomId:0 },
  ];
  return {width:PROTOTYPE_W,height:PROTOTYPE_H,cells,rooms:[room],doors:[],props,start:room,exit:room};
}

export const floorAt = (d: Dungeon, x: number, y: number): boolean =>
  d.cells[Math.floor(y / TILE)]?.[Math.floor(x / TILE)] === Cell.Floor;

const directions: readonly [Side, number, number][] = [["N",0,-1],["E",1,0],["S",0,1],["W",-1,0]];
export function boundary(d: Dungeon): { edges: Edge[]; solids: GridPoint[] } {
  const edges: Edge[] = [];
  const solids = new Map<string, GridPoint>();
  for (let y=0; y<d.height; y++) for (let x=0; x<d.width; x++) {
    if (d.cells[y]?.[x] !== Cell.Floor) continue;
    for (const [side,dx,dy] of directions) {
      const wx=x+dx, wy=y+dy;
      if (d.cells[wy]?.[wx] === Cell.Floor) continue;
      edges.push({x,y,side});
      solids.set(wx + "," + wy,{x:wx,y:wy});
    }
  }
  return {edges,solids:[...solids.values()]};
}

/** World Y of the wall's ground contact; projection height never affects the depth key. */
export function edgeDepth(edge: Edge): number {
  return (edge.y + (edge.side === "N" ? 0 : 1)) * TILE;
}

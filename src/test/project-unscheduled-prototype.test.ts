import { describe, expect, it } from "vitest";
import { prototypeDungeon, boundary, edgeDepth, floorAt, WALL_HEIGHT } from "@/games/project-unscheduled/editor/prototypeLayout";
import { TILE } from "@/games/project-unscheduled/config";
import { Cell } from "@/games/project-unscheduled/dungeon/generator";

describe("Fixed 2.5D interaction prototype",()=>{
  it("has a 14×10 playable room and a connected 3-wide corridor",()=>{
    const d=prototypeDungeon();
    expect(d.cells.flat().filter(c=>c===Cell.Floor)).toHaveLength(155);
    for(let y=5;y<=7;y++)for(let x=15;x<=20;x++)expect(floorAt(d,(x+0.5)*TILE,(y+0.5)*TILE)).toBe(true);
    const {edges,solids}=boundary(d);
    expect(edges).toHaveLength(58);
    expect(edges.some(e=>e.x===15&&e.y===6&&e.side==="E")).toBe(false);
    for(const s of solids)expect(floorAt(d,(s.x+0.5)*TILE,(s.y+0.5)*TILE)).toBe(false);
    expect(new Set(solids.map(s=>s.x+","+s.y)).size).toBe(solids.length);
  });
  it("sorts north and south walls by ground contact, regardless of visual height",()=>{
    expect(edgeDepth({x:3,y:2,side:"N"})).toBe(2*TILE);
    expect(edgeDepth({x:3,y:11,side:"S"})).toBe(12*TILE);
    expect(WALL_HEIGHT).toBeLessThan(TILE);
  });
  it("places five test props away from the corridor entry and the player start",()=>{
    const d=prototypeDungeon();
    expect(d.props).toHaveLength(5);
    expect(d.props.filter(p=>p.name==="barrel")).toHaveLength(3);
    for(const prop of d.props){
      expect(d.cells[prop.y]?.[prop.x]).toBe(Cell.Floor);
      expect(prop.x).toBeLessThan(15);
      expect([prop.x,prop.y]).not.toEqual([9,9]);
    }
  });
});

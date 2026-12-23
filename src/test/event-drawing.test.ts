import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { drawingStage, flightStage, sphereNumbers, tubePace, SPHERE_BALLS } from "@/lib/event-drawing";
import { machineLayout, stageHeight, tubePoint } from "@/lib/drawing-tube";

const end = "2026-12-30T00:00:00Z";
const before = Date.parse("2026-12-29T23:59:59Z");
const after = Date.parse("2026-12-30T00:00:00Z");

describe("raffle and giveaway drawing", () => {
  it("only counts draws made once the event has ended", () => {
    expect(drawingStage(end, 3, 0, before)).toBe("practice");
    expect(drawingStage(null, 3, 0, after)).toBe("practice");
    expect(drawingStage(end, 3, 0, after)).toBe("official");
    expect(drawingStage(end, 3, 2, after)).toBe("official");
  });

  it("stops once the vendor's chosen number of winners is drawn", () => {
    expect(drawingStage(end, 3, 3, after)).toBe("complete");
    expect(drawingStage(end, 1, 1, after)).toBe("complete");
  });

  it("keeps the ball in the tube for most of its journey and lands it at the end", () => {
    expect(flightStage(0).phase).toBe("suction");
    expect(flightStage(0.5).phase).toBe("tube");
    expect(flightStage(0.99).phase).toBe("drop");
    expect(flightStage(1).phase).toBe("landed");
    expect(flightStage(7).phase).toBe("landed");
    let last = -1;
    for (let i = 0; i <= 200; i++) { const s = tubePace(i / 200); expect(s).toBeGreaterThanOrEqual(last); last = s; }
    expect(tubePace(1)).toBe(1);
  });

  it("leaves drawn balls out of the sphere and caps how many are shown", () => {
    expect(sphereNumbers([1, 2, 3, 4], [2])).toEqual([1, 3, 4]);
    const many = Array.from({ length: 500 }, (_, i) => i + 1);
    const shown = sphereNumbers(many, []);
    expect(shown).toHaveLength(SPHERE_BALLS);
    expect(new Set(shown).size).toBe(SPHERE_BALLS);
  });

  it("runs an unnecessarily long tube from the top of the sphere to above the landing spot", () => {
    for (const width of [344, 856]) {
      const m = machineLayout(width, stageHeight(width));
      const [sx, sy] = tubePoint(m.tube, 0); const [ex, ey] = tubePoint(m.tube, 1);
      expect(Math.abs(sx - m.cx)).toBeLessThan(1);
      expect(Math.abs(sy - (m.cy - m.r))).toBeLessThan(m.tubeW);
      expect(Math.abs(ex - m.landX)).toBeLessThan(1);
      expect(ey).toBeLessThan(m.landY - m.landR);
      expect(m.tube.length).toBeGreaterThan(2 * (m.w + m.h));
      expect(m.cy + m.r).toBeLessThanOrEqual(m.h);
    }
  });

  it("lets the database, not the page, pick and hide the winner", () => {
    const sql = readFileSync("drizzle/migrations/0140_event_drawing_machine.sql", "utf8");
    expect(sql).toContain("ORDER BY gen_random_uuid() LIMIT 1");
    expect(sql).toContain("'number', CASE WHEN d.reveal_at <= now() THEN d.ticket_number END");
    expect(sql).toContain("'name', CASE WHEN _owner THEN COALESCE(p.display_name, 'Former member') END");
    expect(sql).toContain("NOT _e.repeat_winners AND d.winner_id = t.buyer_id");
    expect(sql).not.toMatch(/GRANT[^;]*ON public\.vendor_event_draws TO authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION[^;]*public\.event_draw_pick\(uuid\)[^;]*FROM PUBLIC, anon, authenticated/);
  });
});

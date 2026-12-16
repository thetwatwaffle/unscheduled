import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTopScores, TOP_SCORES_LIMIT } from "@/games/waffle-dash/top-scores";
import { TRACKS } from "@/games/waffle-dash/tracks";

const row = (rank: number, ms: number) => ({ rank, display_name: `member${rank}`, character_id: "kryptic", best_time_ms: ms, achieved_at: "2026-12-16T12:00:00Z" });

describe("Waffle Dash top scores", () => {
  it("shows at most the top 10, fastest first", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(12 - i, 30_000 + (12 - i) * 100));
    const scores = parseTopScores(rows);
    expect(TOP_SCORES_LIMIT).toBe(10);
    expect(scores).toHaveLength(10);
    expect(scores.map((s) => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(scores[0]).toMatchObject({ username: "member1", characterName: "Kryptic", timeMs: 30_100 });
  });

  it("drops malformed rows and treats a missing reply as no scores", () => {
    expect(parseTopScores(null)).toEqual([]);
    expect(parseTopScores([row(1, 0), { rank: 2 }, row(3, 31_000)]).map((s) => s.rank)).toEqual([3]);
  });

  it("the database lookup returns 10 rows, one per member, for every track", () => {
    const dir = "drizzle/migrations";
    const file = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().reverse()
      .find((f) => readFileSync(`${dir}/${f}`, "utf8").includes("FUNCTION public.waffle_dash_top_scores"));
    expect(file).toBeDefined();
    const sql = readFileSync(`${dir}/${file ?? ""}`, "utf8");
    expect(sql).toContain("LIMIT 10");
    expect(sql).toContain("DISTINCT ON (r.user_id)");
    for (const track of TRACKS) expect(sql).toContain(`'${track.id}'`);
  });
});

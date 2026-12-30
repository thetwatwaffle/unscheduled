import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readWhatsNewPost, whatsNewToShow } from "@/lib/whats-new";

const row = { id: "week-2", title: "New this week", intro: "", items: [{ title: "Badges", text: "Earn them." }], badge_ids: [] };

describe("what's new pop-up", () => {
  it("shows the newest update until the member closes it, then not again", () => {
    const post = readWhatsNewPost(row);
    expect(whatsNewToShow(post, null)?.id).toBe("week-2");
    expect(whatsNewToShow(post, "week-1")?.id).toBe("week-2");
    expect(whatsNewToShow(post, "week-2")).toBeNull();
    expect(whatsNewToShow(null, null)).toBeNull();
  });
  it("skips an entry with no usable list", () => {
    expect(readWhatsNewPost({ ...row, items: [] })).toBeNull();
    expect(readWhatsNewPost({ ...row, items: "oops" })).toBeNull();
  });
  it("lets members read updates and set only their own seen mark, never write updates", () => {
    const dir = "drizzle/migrations";
    const file = readdirSync(dir).find((name) => name.endsWith("whats_new_popup.sql"));
    const sql = readFileSync(`${dir}/${file}`, "utf8");
    expect(sql).toContain("GRANT SELECT ON public.whats_new_posts TO authenticated;");
    expect(sql).toContain("USING (show_from <= now())");
    expect(sql).toContain("WITH CHECK (user_id = (SELECT auth.uid()))");
  });
});

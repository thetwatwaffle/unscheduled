import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

describe("saving a member's visiting address", () => {
  it("saves the first sighting, skips repeats for five minutes, then saves again", async () => {
    const { visitNeedsSaving } = await import("@/lib/moderation.server");
    const seen = new Map<string, number>();
    expect(visitNeedsSaving("member|1.2.3.4", 0, seen)).toBe(true);
    expect(visitNeedsSaving("member|1.2.3.4", 4 * 60 * 1000, seen)).toBe(false);
    expect(visitNeedsSaving("member|5.6.7.8", 4 * 60 * 1000, seen)).toBe(true);
    expect(visitNeedsSaving("member|1.2.3.4", 5 * 60 * 1000, seen)).toBe(true);
  });
});

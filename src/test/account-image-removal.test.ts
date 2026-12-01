import { expect, it, vi } from "vitest";
const storage = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { storage } }));
import { removeAccountImages } from "@/lib/moderation.server";
it("removes both store and personal profile pictures when an account is banned", async () => {
  const removed: string[] = [];
  storage.from.mockImplementation((bucket: string) => ({
    list: vi.fn().mockResolvedValueOnce({ data: [{ name: "photo.png" }], error: null }).mockResolvedValue({ data: [], error: null }),
    remove: vi.fn(async (paths: string[]) => { removed.push(`${bucket}:${paths[0]}`); return { error: null }; }),
  }));
  await removeAccountImages("member-id");
  expect(removed).toEqual(["market:member-id/photo.png", "member-profiles:member-id/photo.png"]);
});
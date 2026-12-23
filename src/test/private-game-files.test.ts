import { beforeEach, expect, it, vi } from "vitest";

const { download, session, createSignedUrls } = vi.hoisted(() => ({ download: vi.fn(), session: vi.fn(), createSignedUrls: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: session }, storage: { from: () => ({ download, createSignedUrls }) } },
}));
import { clearPrivateGameFiles, loadPrivateGameFiles } from "@/components/games/private-game-files";

const as = (id: string | null) => session.mockResolvedValue({ data: { session: id ? { user: { id } } : null } });
let made = 0;
const revoked: string[] = [];
beforeEach(() => {
  clearPrivateGameFiles();
  vi.clearAllMocks(); made = 0; revoked.length = 0;
  URL.createObjectURL = () => `blob:test-${++made}`;
  URL.revokeObjectURL = (url: string) => { revoked.push(url); };
  download.mockImplementation(async () => ({ data: new Blob(["x"]), error: null }));
  as("member-a");
});

it("fetches each file with the member's session and never asks for a shareable link", async () => {
  const urls = await loadPrivateGameFiles("g/", ["a.png", "b.png"]);
  expect([...urls.keys()]).toEqual(["a.png", "b.png"]);
  for (const url of urls.values()) expect(url).toMatch(/^blob:/);
  expect(download.mock.calls.map(([path]) => path)).toEqual(["g/a.png", "g/b.png"]);
  expect(createSignedUrls).not.toHaveBeenCalled();
});

it("leaves out a file storage refuses and fails when every file is refused", async () => {
  download.mockImplementation(async (path: string) => path === "g/paid.png" ? { data: null, error: { message: "refused" } } : { data: new Blob(["x"]), error: null });
  expect([...(await loadPrivateGameFiles("g/", ["a.png", "paid.png"])).keys()]).toEqual(["a.png"]);
  download.mockResolvedValue({ data: null, error: { message: "refused" } });
  await expect(loadPrivateGameFiles("h/", ["a.png"])).rejects.toThrow("Game files are unavailable.");
});

it("gives a signed-out visitor nothing and drops what the last member held", async () => {
  const first = await loadPrivateGameFiles("g/", ["a.png"]);
  as(null);
  await expect(loadPrivateGameFiles("g/", ["a.png"])).rejects.toThrow("Sign in to play.");
  expect(revoked).toEqual([...first.values()]);
  as("member-b");
  await loadPrivateGameFiles("g/", ["a.png"]);
  expect(download).toHaveBeenCalledTimes(2);
});

it("starts without the files marked for later and hands them over afterwards", async () => {
  const more = new Promise<Map<string, string>>((resolve) => {
    void loadPrivateGameFiles("g/", ["a.png", "song.mp3"], { later: (f) => f.endsWith(".mp3"), onMore: resolve }).then((urls) => {
      expect([...urls.keys()]).toEqual(["a.png"]);
    });
  });
  expect([...(await more).keys()]).toEqual(["a.png", "song.mp3"]);
});

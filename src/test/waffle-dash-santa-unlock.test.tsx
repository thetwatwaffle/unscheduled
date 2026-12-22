import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";
import { useRaceProgress } from "@/components/games/waffle-dash/useRaceProgress";
import type { AccountRecord, RaceProgress } from "@/games/waffle-dash/records";

const loadCount = vi.fn<() => Promise<number>>();

vi.mock("@/games/waffle-dash/audio", () => ({ sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn() } }));
vi.mock("@/components/games/waffle-dash/GameScreen", () => ({
  GameScreen: ({ onFinish, onQuit }: { onFinish: (ms: number, log: string | null) => void; onQuit: () => void }) => (
    <div>
      <button type="button" onClick={() => onFinish(45000, "log")}>finish run</button>
      <button type="button" onClick={onQuit}>quit run</button>
    </div>
  ),
}));
vi.mock("@/lib/waffle-dash-records", () => ({
  waffleDashProgressOptions: (memberId: string) => ({ queryKey: ["waffle-dash-progress", memberId], queryFn: () => loadCount(), retry: false }),
}));

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
});
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("waffle-dash:seen-how-to", "1");
  loadCount.mockReset();
});
afterEach(cleanup);

const progress = (over: Partial<RaceProgress> = {}): RaceProgress => ({ racesFinished: 0, secretUnlocked: false, noteCount: vi.fn(), celebrate: false, dismissCelebration: vi.fn(), ...over });

const record = (): AccountRecord => ({ load: "ready", bestMs: null, save: { status: "idle" }, begin: vi.fn(), submit: vi.fn(), retryLoad: vi.fn(), retrySave: vi.fn() });

describe("which races count towards Santa TwatWaffler", () => {
  it("hands only the member's own finished run, with its recording, to the site; never a guest's or a run they quit", async () => {
    const r = record();
    render(<WaffleDashApp memberId="member-1" memberName="Member" record={r} progress={progress()} />);
    await screen.findByRole("button", { name: "Start race" });
    fireEvent.change(screen.getByLabelText("Additional player name"), { target: { value: "Guest" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start race" }));
    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "quit run" }));
    expect(r.submit).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledExactlyOnceWith(45000, "log");
    fireEvent.click(screen.getByRole("button", { name: "Next: Guest" }));
    fireEvent.click(screen.getByRole("button", { name: "I'm Guest — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledOnce();
  });

  it("gives the browser no way to count a race by itself", () => {
    const hook = readFileSync("src/components/games/waffle-dash/useRaceProgress.ts", "utf8");
    const lib = readFileSync("src/lib/waffle-dash-records.ts", "utf8");
    expect(hook).not.toMatch(/rpc|submitWaffleDashRace/);
    expect(lib).not.toContain("record_waffle_dash_race");
  });
});

describe("the unlock pop-up", () => {
  it("shows the owner's exact words with confetti and closes", async () => {
    const p = progress({ racesFinished: 5, secretUnlocked: true, celebrate: true });
    const { container } = render(<WaffleDashApp memberId="member-1" memberName="Member" progress={p} />);
    const dialog = await screen.findByRole("dialog", { name: "Congratulations, You unlocked Santa TwatWaffler!" });
    expect(dialog).toBeTruthy();
    expect(container.querySelectorAll("canvas.pointer-events-none")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Ho ho go!" }));
    expect(p.dismissCelebration).toHaveBeenCalledOnce();
  });

  it("stays away without an unlock", async () => {
    render(<WaffleDashApp memberId="member-1" memberName="Member" progress={progress({ racesFinished: 4 })} />);
    await screen.findByRole("button", { name: "Start race" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("counting races on the account", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 16, 12));
  });
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return renderHook(() => useRaceProgress("member-1"), { wrapper });
  };

  it("celebrates on the 5th confirmed race and not before or after", async () => {
    loadCount.mockResolvedValue(3);
    const { result } = setup();
    await waitFor(() => expect(result.current.racesFinished).toBe(3));
    act(() => result.current.noteCount(4));
    await waitFor(() => expect(result.current.racesFinished).toBe(4));
    expect(result.current.celebrate).toBe(false);
    expect(result.current.secretUnlocked).toBe(false);
    act(() => result.current.noteCount(5));
    await waitFor(() => expect(result.current.celebrate).toBe(true));
    expect(result.current.secretUnlocked).toBe(true);
    act(() => result.current.dismissCelebration());
    act(() => result.current.noteCount(6));
    await waitFor(() => expect(result.current.racesFinished).toBe(6));
    expect(result.current.celebrate).toBe(false);
  });

  it("ignores a count that is not a whole confirmed number", async () => {
    loadCount.mockResolvedValue(4);
    const { result } = setup();
    await waitFor(() => expect(result.current.racesFinished).toBe(4));
    act(() => result.current.noteCount(0));
    act(() => result.current.noteCount(4.5));
    expect(result.current.racesFinished).toBe(4);
    expect(result.current.celebrate).toBe(false);
  });
});

describe("database replies and rules", () => {
  it("keeps Santa TwatWaffler's times locked in the database until 5 races", () => {
    const sql = readFileSync("drizzle/migrations/0089_waffle_dash_santa_unlock.sql", "utf8");
    expect(sql).toMatch(/_character_id = 'santa-waffle' AND COALESCE\(.*races_finished.*, 0\) < 5/s);
    expect(sql).toContain("REVOKE ALL ON public.waffle_dash_progress FROM PUBLIC, anon, authenticated");
  });

  it("rejects Santa's times outside December and January in both score-saving forms", () => {
    const sql = readFileSync("drizzle/migrations/0097_santa_december_january.sql", "utf8");
    expect(sql.match(/EXTRACT\(MONTH FROM now\(\)\) NOT IN \(12, 1\)/g)).toHaveLength(2);
    expect(sql.match(/races_finished.*< 5/g)).toHaveLength(2);
  });
});

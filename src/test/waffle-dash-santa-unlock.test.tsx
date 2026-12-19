import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";
import { useRaceProgress } from "@/components/games/waffle-dash/useRaceProgress";
import { parseRaceReply, type RaceProgress, type RaceReply } from "@/games/waffle-dash/records";

const submitRace = vi.fn<() => Promise<RaceReply | null>>();
const loadCount = vi.fn<() => Promise<number>>();

vi.mock("@/games/waffle-dash/audio", () => ({ sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn() } }));
vi.mock("@/components/games/waffle-dash/GameScreen", () => ({
  GameScreen: ({ onFinish, onQuit }: { onFinish: (ms: number) => void; onQuit: () => void }) => (
    <div>
      <button type="button" onClick={() => onFinish(45000)}>finish run</button>
      <button type="button" onClick={onQuit}>quit run</button>
    </div>
  ),
}));
vi.mock("@/lib/waffle-dash-records", () => ({
  waffleDashProgressOptions: (memberId: string) => ({ queryKey: ["waffle-dash-progress", memberId], queryFn: () => loadCount(), retry: false }),
  submitWaffleDashRace: () => submitRace(),
}));

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
});
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("waffle-dash:seen-how-to", "1");
  submitRace.mockReset();
  loadCount.mockReset();
});
afterEach(cleanup);

const progress = (over: Partial<RaceProgress> = {}): RaceProgress => ({ racesFinished: 0, secretUnlocked: false, countRace: vi.fn(), celebrate: false, dismissCelebration: vi.fn(), ...over });

describe("which races count towards Santa TwatWaffler", () => {
  it("counts the member's own finished run, never a guest's or a run they quit", async () => {
    const p = progress();
    render(<WaffleDashApp memberId="member-1" memberName="Member" progress={p} />);
    await screen.findByRole("button", { name: "Start race" });
    fireEvent.change(screen.getByLabelText("Additional player name"), { target: { value: "Guest" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start race" }));
    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "quit run" }));
    expect(p.countRace).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(p.countRace).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Next: Guest" }));
    fireEvent.click(screen.getByRole("button", { name: "I'm Guest — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(p.countRace).toHaveBeenCalledOnce();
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
    submitRace.mockResolvedValueOnce({ status: "counted", racesFinished: 4 });
    act(() => result.current.countRace());
    await waitFor(() => expect(result.current.racesFinished).toBe(4));
    expect(result.current.celebrate).toBe(false);
    expect(result.current.secretUnlocked).toBe(false);
    submitRace.mockResolvedValueOnce({ status: "counted", racesFinished: 5 });
    act(() => result.current.countRace());
    await waitFor(() => expect(result.current.celebrate).toBe(true));
    expect(result.current.secretUnlocked).toBe(true);
    act(() => result.current.dismissCelebration());
    submitRace.mockResolvedValueOnce({ status: "counted", racesFinished: 6 });
    act(() => result.current.countRace());
    await waitFor(() => expect(result.current.racesFinished).toBe(6));
    expect(result.current.celebrate).toBe(false);
  });

  it("keeps an unconfirmed race and retries it with the next one", async () => {
    loadCount.mockResolvedValue(3);
    const { result } = setup();
    await waitFor(() => expect(result.current.racesFinished).toBe(3));
    submitRace.mockResolvedValueOnce(null);
    act(() => result.current.countRace());
    await waitFor(() => expect(submitRace).toHaveBeenCalledOnce());
    expect(result.current.racesFinished).toBe(3);
    submitRace.mockResolvedValueOnce({ status: "counted", racesFinished: 4 }).mockResolvedValueOnce({ status: "counted", racesFinished: 5 });
    act(() => result.current.countRace());
    await waitFor(() => expect(result.current.celebrate).toBe(true));
    expect(submitRace).toHaveBeenCalledTimes(3);
  });

  it("counts nothing while viewing as a member", async () => {
    loadCount.mockResolvedValue(4);
    const { result } = setup();
    await waitFor(() => expect(result.current.racesFinished).toBe(4));
    submitRace.mockResolvedValue({ status: "view-as" });
    act(() => result.current.countRace());
    await waitFor(() => expect(submitRace).toHaveBeenCalledOnce());
    expect(result.current.racesFinished).toBe(4);
    expect(result.current.celebrate).toBe(false);
  });
});

describe("database replies and rules", () => {
  it("accepts only a confirmed count", () => {
    expect(parseRaceReply({ status: "counted", races_finished: 5 })).toEqual({ status: "counted", racesFinished: 5 });
    expect(parseRaceReply({ status: "view_as" })).toEqual({ status: "view-as" });
    // A race the site did not time is refused, and never read as counted.
    expect(parseRaceReply({ status: "not_counted", races_finished: 4 })).toEqual({ status: "not-counted" });
    expect(parseRaceReply({ status: "counted" })).toBeNull();
    expect(parseRaceReply(null)).toBeNull();
  });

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

import { readFileSync } from "node:fs";
import { useEffect } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";
import { useAccountRecord } from "@/components/games/waffle-dash/useAccountRecord";
import { minPossibleMs, parseSaveReply, parseStartReply, type AccountRecord, type RunReply, type StartReply } from "@/games/waffle-dash/records";
import { TRACKS } from "@/games/waffle-dash/tracks";

const submitRun = vi.fn<(characterId?: string, trackId?: string, raceId?: string, log?: string) => Promise<RunReply | null>>();
const startRace = vi.fn<(trackId?: string) => Promise<StartReply | null>>();
const loadBest = vi.fn<() => Promise<number | null>>();

vi.mock("@/games/waffle-dash/audio", () => ({ sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn() } }));
vi.mock("@/components/games/waffle-dash/GameScreen", () => ({
  GameScreen: ({ onRaceStart, onFinish, onQuit }: { onRaceStart?: () => void; onFinish: (ms: number, log: string | null) => void; onQuit: () => void }) => {
    useEffect(() => onRaceStart?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
    return (
    <div>
      <button type="button" onClick={() => onFinish(45000, "log")}>finish run</button>
      <button type="button" onClick={onQuit}>quit run</button>
    </div>
    );
  },
}));
vi.mock("@/lib/waffle-dash-records", () => ({
  waffleDashRecordOptions: (memberId: string, characterId = "classic-waffle", trackId = "breakfast-table") => ({ queryKey: ["waffle-dash-record", memberId, trackId, characterId], queryFn: () => loadBest(), retry: false }),
  submitWaffleDashRun: (characterId?: string, trackId?: string, raceId?: string, log?: string) => submitRun(characterId, trackId, raceId, log),
  startWaffleDashRace: (trackId?: string) => startRace(trackId),
}));

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("waffle-dash:seen-how-to", "1");
  submitRun.mockReset();
  loadBest.mockReset();
  startRace.mockReset();
  let races = 0;
  startRace.mockImplementation(() => Promise.resolve({ status: "started", raceId: `race-${(races += 1)}` }));
});
afterEach(cleanup);

const record = (): AccountRecord => ({ load: "ready", bestMs: null, save: { status: "idle" }, begin: vi.fn(), submit: vi.fn(), retryLoad: vi.fn(), retrySave: vi.fn() });

describe("which runs reach the member's account", () => {
  it("submits the signed-in member's finished run and never a guest's", async () => {
    const r = record();
    render(<WaffleDashApp memberId="member-1" memberName="Member" record={r} />);
    await screen.findByRole("button", { name: "Start race" });
    fireEvent.change(screen.getByLabelText("Additional player name"), { target: { value: "Guest" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start race" }));

    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    expect(r.begin).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledExactlyOnceWith(45000, "log");

    fireEvent.click(screen.getByRole("button", { name: "Next: Guest" }));
    expect(screen.queryByTestId("account-best")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "I'm Guest — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledOnce();
    // a guest's race is never timed against the member's account
    expect(r.begin).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("account-save")).toBeNull();
  });

  it("submits nothing when the member quits before finishing", async () => {
    const r = record();
    render(<WaffleDashApp memberId="member-1" memberName="Member" record={r} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start race" }));
    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "quit run" }));
    expect(r.submit).not.toHaveBeenCalled();
  });
});

describe("saving to the account", () => {
  const setup = () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return renderHook(() => useAccountRecord("member-1"), { wrapper });
  };

  it("reports a failed write as failed, then saves the faster pending time on retry", async () => {
    loadBest.mockResolvedValue(null);
    submitRun.mockResolvedValue(null);
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));

    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "failed", timeMs: 45000 }));
    expect(result.current.bestMs).toBeNull();

    // a slower run must not replace the unsaved faster one, which keeps its own race
    act(() => result.current.begin());
    act(() => result.current.submit(47000, "log"));
    await waitFor(() => expect(submitRun).toHaveBeenCalledTimes(2));
    expect(submitRun).toHaveBeenLastCalledWith("classic-waffle", "breakfast-table", "race-1", "log");
    await waitFor(() => expect(result.current.save).toEqual({ status: "failed", timeMs: 45000 }));

    submitRun.mockResolvedValue({ save: { status: "saved", bestMs: 45000 }, racesFinished: 1 });
    act(() => result.current.retrySave());
    await waitFor(() => expect(result.current.save).toEqual({ status: "saved", bestMs: 45000 }));
    expect(result.current.bestMs).toBe(45000);
  });

  it("saves under the character the member raced as, and only a playable one", async () => {
    loadBest.mockResolvedValue(null);
    submitRun.mockResolvedValue({ save: { status: "saved", bestMs: 45000 }, racesFinished: 1 });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ c }: { c: string }) => useAccountRecord("member-1", c), { wrapper, initialProps: { c: "classic-waffle" } });
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(submitRun).toHaveBeenLastCalledWith("classic-waffle", "breakfast-table", "race-1", "log"));
    rerender({ c: "reindeer" });
    act(() => result.current.begin());
    act(() => result.current.submit(40000, "log"));
    expect(submitRun).toHaveBeenCalledTimes(1);
  });

  it("keeps the stored best when the database says the run was not faster", async () => {
    loadBest.mockResolvedValue(43210);
    submitRun.mockResolvedValue({ save: { status: "kept", bestMs: 43210 }, racesFinished: 1 });
    const { result } = setup();
    await waitFor(() => expect(result.current.bestMs).toBe(43210));
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "kept", bestMs: 43210 }));
    expect(result.current.bestMs).toBe(43210);
  });

  it("reports a load failure without blocking play, and ignores unfinished or impossible times", async () => {
    loadBest.mockRejectedValue(new Error("offline"));
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("error"));
    act(() => result.current.submit(0, "log"));
    act(() => result.current.submit(999999, "log"));
    expect(submitRun).not.toHaveBeenCalled();
    expect(result.current.save).toEqual({ status: "idle" });
  });

  it("never sends a run the site did not time", async () => {
    loadBest.mockResolvedValue(null);
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }));
    expect(submitRun).not.toHaveBeenCalled();
  });

  it("never sends a run that was not recorded, because the site has nothing to replay", async () => {
    loadBest.mockResolvedValue(null);
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));
    act(() => result.current.begin());
    act(() => result.current.submit(45000));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }));
    expect(submitRun).not.toHaveBeenCalled();
  });

  it("passes on the race count only when the site confirmed the race", async () => {
    loadBest.mockResolvedValue(null);
    const counted = vi.fn();
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useAccountRecord("member-1", "classic-waffle", "breakfast-table", counted), { wrapper });
    await waitFor(() => expect(result.current.load).toBe("ready"));
    submitRun.mockResolvedValueOnce({ save: { status: "rejected" }, racesFinished: null });
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }));
    expect(counted).not.toHaveBeenCalled();
    submitRun.mockResolvedValueOnce({ save: { status: "saved", bestMs: 45000 }, racesFinished: 5 });
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(counted).toHaveBeenCalledExactlyOnceWith(5));
  });

  it("uses each race start for one run only", async () => {
    loadBest.mockResolvedValue(null);
    submitRun.mockResolvedValue({ save: { status: "saved", bestMs: 45000 }, racesFinished: 1 });
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "saved", bestMs: 45000 }));
    act(() => result.current.submit(40000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }));
    expect(submitRun).toHaveBeenCalledExactlyOnceWith("classic-waffle", "breakfast-table", "race-1", "log");
  });

  it("does not save when the site could not note the start, even after a second try", async () => {
    loadBest.mockResolvedValue(null);
    startRace.mockReset();
    startRace.mockResolvedValue(null);
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }), { timeout: 4000 });
    expect(startRace).toHaveBeenCalledTimes(2);
    expect(submitRun).not.toHaveBeenCalled();
  });

  it("shows a run the site refused as not saved, without offering a retry", async () => {
    loadBest.mockResolvedValue(41000);
    submitRun.mockResolvedValue({ save: { status: "rejected" }, racesFinished: 1 });
    const { result } = setup();
    await waitFor(() => expect(result.current.bestMs).toBe(41000));
    act(() => result.current.begin());
    act(() => result.current.submit(35000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "rejected" }));
    expect(result.current.bestMs).toBe(41000);
    act(() => result.current.retrySave());
    expect(submitRun).toHaveBeenCalledTimes(1);
  });

  it("saves nothing while viewing as a member", async () => {
    loadBest.mockResolvedValue(null);
    startRace.mockReset();
    startRace.mockResolvedValue({ status: "view-as" });
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("ready"));
    act(() => result.current.begin());
    act(() => result.current.submit(45000, "log"));
    await waitFor(() => expect(result.current.save).toEqual({ status: "view-as" }));
    expect(submitRun).not.toHaveBeenCalled();
  });
});

describe("the site's own race timing", () => {
  const sql = readFileSync("drizzle/migrations/0093_waffle_dash_race_timing.sql", "utf8");

  it("refuses times faster than each track allows, using the same limits as the game", () => {
    expect(minPossibleMs("breakfast-table")).toBe(34300);
    expect(minPossibleMs("the-internet")).toBe(32100);
    for (const def of TRACKS) expect(sql).toContain(`WHEN '${def.id}' THEN ${minPossibleMs(def.id)}`);
    expect(sql).toContain("_time_ms < public.waffle_dash_min_time_ms(_track_id)");
  });

  it("refuses a time longer than really passed since the member's own start on that track", () => {
    expect(sql).toContain("s.race_id = _race_id AND s.user_id = auth.uid() AND s.track_id = _track_id");
    expect(sql).toContain("EXTRACT(EPOCH FROM clock_timestamp() - _start.started_at) * 1000 < _time_ms");
    expect(sql).toContain("_start.submitted_time_ms <> _time_ms");
  });

  it("keeps race starts out of every browser's reach", () => {
    expect(sql).toContain("REVOKE ALL ON public.waffle_dash_race_starts FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("ALTER TABLE public.waffle_dash_race_starts ENABLE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/CREATE POLICY[^;]*waffle_dash_race_starts/);
  });

  it("reads only confirmed replies", () => {
    expect(parseStartReply({ status: "started", race_id: "0b0e6a9c-1f2d-4c3b-8a7e-5d6f7a8b9c0d" })).toEqual({ status: "started", raceId: "0b0e6a9c-1f2d-4c3b-8a7e-5d6f7a8b9c0d" });
    expect(parseStartReply({ status: "started" })).toBeNull();
    expect(parseStartReply({ status: "view_as" })).toEqual({ status: "view-as" });
    expect(parseSaveReply({ status: "rejected" })).toEqual({ status: "rejected" });
  });
});

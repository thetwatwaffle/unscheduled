import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";
import { useAccountRecord } from "@/components/games/waffle-dash/useAccountRecord";
import type { AccountRecord, SaveReply } from "@/games/waffle-dash/records";

const submitRun = vi.fn<(timeMs: number, characterId?: string, trackId?: string) => Promise<SaveReply | null>>();
const loadBest = vi.fn<() => Promise<number | null>>();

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
  waffleDashRecordOptions: (memberId: string, characterId = "classic-waffle", trackId = "breakfast-table") => ({ queryKey: ["waffle-dash-record", memberId, trackId, characterId], queryFn: () => loadBest(), retry: false }),
  submitWaffleDashRun: (timeMs: number, characterId?: string, trackId?: string) => submitRun(timeMs, characterId, trackId),
}));

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("waffle-dash:seen-how-to", "1");
  submitRun.mockReset();
  loadBest.mockReset();
});
afterEach(cleanup);

const record = (): AccountRecord => ({ load: "ready", bestMs: null, save: { status: "idle" }, submit: vi.fn(), retryLoad: vi.fn(), retrySave: vi.fn() });

describe("which runs reach the member's account", () => {
  it("submits the signed-in member's finished run and never a guest's", async () => {
    const r = record();
    render(<WaffleDashApp memberId="member-1" memberName="Member" record={r} />);
    await screen.findByRole("button", { name: "Start race" });
    fireEvent.change(screen.getByLabelText("Additional player name"), { target: { value: "Guest" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start race" }));

    fireEvent.click(await screen.findByRole("button", { name: "I'm Member — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledExactlyOnceWith(45000);

    fireEvent.click(screen.getByRole("button", { name: "Next: Guest" }));
    expect(screen.queryByTestId("account-best")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "I'm Guest — Go!" }));
    fireEvent.click(screen.getByRole("button", { name: "finish run" }));
    expect(r.submit).toHaveBeenCalledOnce();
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

    act(() => result.current.submit(45000));
    await waitFor(() => expect(result.current.save).toEqual({ status: "failed", timeMs: 45000 }));
    expect(result.current.bestMs).toBeNull();

    // a slower run must not replace the unsaved faster one
    act(() => result.current.submit(47000));
    await waitFor(() => expect(submitRun).toHaveBeenCalledTimes(2));
    expect(submitRun).toHaveBeenLastCalledWith(45000, "classic-waffle", "breakfast-table");
    await waitFor(() => expect(result.current.save).toEqual({ status: "failed", timeMs: 45000 }));

    submitRun.mockResolvedValue({ status: "saved", bestMs: 45000 });
    act(() => result.current.retrySave());
    await waitFor(() => expect(result.current.save).toEqual({ status: "saved", bestMs: 45000 }));
    expect(result.current.bestMs).toBe(45000);
  });

  it("saves under the character the member raced as, and only a playable one", async () => {
    loadBest.mockResolvedValue(null);
    submitRun.mockResolvedValue({ status: "saved", bestMs: 45000 });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ c }: { c: string }) => useAccountRecord("member-1", c), { wrapper, initialProps: { c: "classic-waffle" } });
    act(() => result.current.submit(45000));
    await waitFor(() => expect(submitRun).toHaveBeenLastCalledWith(45000, "classic-waffle", "breakfast-table"));
    rerender({ c: "reindeer" });
    act(() => result.current.submit(40000));
    expect(submitRun).toHaveBeenCalledTimes(1);
  });

  it("keeps the stored best when the database says the run was not faster", async () => {
    loadBest.mockResolvedValue(43210);
    submitRun.mockResolvedValue({ status: "kept", bestMs: 43210 });
    const { result } = setup();
    await waitFor(() => expect(result.current.bestMs).toBe(43210));
    act(() => result.current.submit(45000));
    await waitFor(() => expect(result.current.save).toEqual({ status: "kept", bestMs: 43210 }));
    expect(result.current.bestMs).toBe(43210);
  });

  it("reports a load failure without blocking play, and ignores unfinished or impossible times", async () => {
    loadBest.mockRejectedValue(new Error("offline"));
    const { result } = setup();
    await waitFor(() => expect(result.current.load).toBe("error"));
    act(() => result.current.submit(0));
    act(() => result.current.submit(999999));
    expect(submitRun).not.toHaveBeenCalled();
    expect(result.current.save).toEqual({ status: "idle" });
  });
});

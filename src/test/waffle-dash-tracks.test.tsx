import { readFileSync, readdirSync } from "node:fs";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HowToPlay } from "@/components/games/waffle-dash/HowToPlay";
import { Lobby } from "@/components/games/waffle-dash/screens";
import { useAccountRecord } from "@/components/games/waffle-dash/useAccountRecord";
import { createGame, NO_EVENT_TIME, step, STEP, type Input } from "@/games/waffle-dash/engine";
import { backToLobby, emptyParty, parseParty, setTrack, startParty, trackIdOf, withMemberPlayer } from "@/games/waffle-dash/party";
import type { RunReply } from "@/games/waffle-dash/records";
import { getTrack, HALF_W, newTrackPoint, sampleTrack } from "@/games/waffle-dash/track";
import { DEFAULT_TRACK_ID, getTrackDef, INTERNET_TRACK_ID, TRACKS } from "@/games/waffle-dash/tracks";

const submitRun = vi.fn<(characterId?: string, trackId?: string, raceId?: string, log?: string) => Promise<RunReply | null>>();
vi.mock("@/lib/waffle-dash-records", () => ({
  waffleDashRecordOptions: (memberId: string, characterId = "classic-waffle", trackId = "breakfast-table") => ({ queryKey: ["waffle-dash-record", memberId, trackId, characterId], queryFn: () => Promise.resolve(null), retry: false }),
  submitWaffleDashRun: (characterId?: string, trackId?: string, raceId?: string, log?: string) => submitRun(characterId, trackId, raceId, log),
  startWaffleDashRace: (trackId?: string) => Promise.resolve({ status: "started", raceId: `race-on-${trackId ?? ""}` }),
}));

beforeEach(() => submitRun.mockReset());
afterEach(cleanup);

const idle: Input = { x: 0, brake: 0, boost: false, bacon: false };
const member = { id: "m", name: "Ann" };
const noop = () => {};

describe("Waffle Dash tracks", () => {
  it("offers the breakfast table and the internet, each bending gently enough for its width", () => {
    expect(TRACKS.map((t) => t.id)).toEqual(["breakfast-table", "the-internet"]);
    for (const def of TRACKS) {
      const t = getTrack(def.id);
      const a = newTrackPoint();
      const b = newTrackPoint();
      let maxTurn = 0;
      for (let s = 0; s < t.length; s += 20) {
        sampleTrack(t, s, a);
        sampleTrack(t, s + 20, b);
        let d = Math.abs(b.angle - a.angle);
        if (d > Math.PI) d = Math.PI * 2 - d;
        maxTurn = Math.max(maxTurn, d / 20);
      }
      expect(1 / maxTurn).toBeGreaterThan(HALF_W * 2);
    }
    expect(getTrack(INTERNET_TRACK_ID).length).not.toBe(getTrack(DEFAULT_TRACK_ID).length);
  });

  it("gives every internet racer the same layout, different from the breakfast table", () => {
    const a = createGame({ trackId: INTERNET_TRACK_ID });
    expect(createGame({ trackId: INTERNET_TRACK_ID }).objs).toEqual(a.objs);
    expect(a.objs).not.toEqual(createGame().objs);
    for (const kind of ["fork", "syrup", "butter", "jam", "bacon"]) expect(a.objs.some((o) => o.kind === kind)).toBe(true);
  });

  it("takes the same clean-run time on both tracks", () => {
    for (const def of TRACKS) {
      const g = createGame({ trackId: def.id, objs: [], countdown: 0 });
      while (g.status !== "finished") step(g, idle);
      expect((g.finishMs ?? 0) / 1000).toBeGreaterThan(NO_EVENT_TIME);
      expect((g.finishMs ?? 0) / 1000).toBeLessThan(NO_EVENT_TIME + 1);
    }
  });

  it("puts error pop-ups near the middle of the internet lane and all but stops a runner who hits one", () => {
    const popups = createGame({ trackId: INTERNET_TRACK_ID }).objs.filter((o) => o.kind === "butter");
    expect(popups.some((o) => Math.abs(o.d) <= getTrackDef(INTERNET_TRACK_ID).slipSpread)).toBe(true);
    const speedAfterHit = (trackId: string) => {
      const g = createGame({ trackId, countdown: 0, objs: [{ id: 0, kind: "butter", s: 2000, d: 0, r: 24, side: 1, period: 2, phase: 0, reach: 0, taken: false }] });
      while (!g.events.includes("butter")) step(g, idle);
      for (let i = 0; i < 0.8 / STEP; i++) step(g, idle);
      return g.p.speed / g.baseSpeed;
    };
    expect(speedAfterHit(INTERNET_TRACK_ID)).toBeLessThan(0.4);
    expect(speedAfterHit(DEFAULT_TRACK_ID)).toBeGreaterThan(0.8);
  });

  it("lists every track id in the newest account-save rule", () => {
    const dir = "drizzle/migrations";
    const newest = readdirSync(dir).filter((f) => f.endsWith(".sql") && readFileSync(`${dir}/${f}`, "utf8").includes("FUNCTION public.record_waffle_dash_run")).sort().pop();
    const sql = readFileSync(`${dir}/${newest ?? ""}`, "utf8");
    for (const def of TRACKS) expect(sql).toContain(`'${def.id}'`);
  });
});

describe("choosing a track", () => {
  it("keeps old parties on the breakfast table and only changes track before the round starts", () => {
    const old = parseParty(JSON.stringify({ players: [member], results: {}, turn: 0, phase: "lobby", seq: 0 }));
    expect(trackIdOf(old)).toBe(DEFAULT_TRACK_ID);
    const net = setTrack(withMemberPlayer(emptyParty(), member), INTERNET_TRACK_ID);
    expect(trackIdOf(net)).toBe(INTERNET_TRACK_ID);
    expect(trackIdOf(parseParty(JSON.stringify(net)))).toBe(INTERNET_TRACK_ID);
    expect(trackIdOf(setTrack(net, "nowhere"))).toBe(INTERNET_TRACK_ID);
    const racing = startParty(net);
    expect(trackIdOf(setTrack(racing, DEFAULT_TRACK_ID))).toBe(INTERNET_TRACK_ID);
    expect(trackIdOf(setTrack(backToLobby(racing), DEFAULT_TRACK_ID))).toBe(DEFAULT_TRACK_ID);
    expect(trackIdOf(parseParty(JSON.stringify({ ...net, trackId: "nowhere" })))).toBe(DEFAULT_TRACK_ID);
  });

  it("lets the lobby pick The Internet and shows that track's hazards and pickups", () => {
    const onTrack = vi.fn();
    const lobby = (trackId: string) => (
      <Lobby party={setTrack(withMemberPlayer(emptyParty(), member), trackId)} memberId="m" soundOn onToggleSound={noop} onAdd={noop} onRemove={noop} onMove={noop} onCharacter={noop} onTrack={onTrack} onStart={noop} onClear={noop} onHelp={noop} />
    );
    const { rerender } = render(lobby(DEFAULT_TRACK_ID));
    expect(screen.getByRole("button", { name: "Breakfast Table" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "The Internet" }));
    expect(onTrack).toHaveBeenCalledWith(INTERNET_TRACK_ID);
    rerender(lobby(INTERNET_TRACK_ID));
    expect(screen.getByRole("button", { name: "The Internet" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("track-blurb").textContent).toMatch(/Live wires, viruses and error pop-ups/);
    cleanup();
    render(<HowToPlay onClose={noop} trackId={INTERNET_TRACK_ID} />);
    for (const name of ["Lightning bolt", "USB stick", "Computer virus", "Live wires", "Error pop-up"]) expect(screen.getByRole("heading", { name: new RegExp(name) })).toBeTruthy();
    expect(screen.queryByText(/Syrup puddle/)).toBeNull();
  });

  it("saves an internet run under the internet track, never the breakfast table", async () => {
    submitRun.mockResolvedValue({ save: { status: "saved", bestMs: 44000 }, racesFinished: 1 });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useAccountRecord("member-1", "classic-waffle", INTERNET_TRACK_ID), { wrapper });
    await waitFor(() => expect(result.current.load).toBe("ready"));
    result.current.begin();
    result.current.submit(44000, "log");
    await waitFor(() => expect(submitRun).toHaveBeenCalledWith("classic-waffle", INTERNET_TRACK_ID, `race-on-${INTERNET_TRACK_ID}`, "log"));
    expect(submitRun).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(client.getQueryData(["waffle-dash-record", "member-1", INTERNET_TRACK_ID, "classic-waffle"])).toBe(44000));
    expect(client.getQueryData(["waffle-dash-record", "member-1", DEFAULT_TRACK_ID, "classic-waffle"])).not.toBe(44000);
  });
});
